import { get, push, ref, runTransaction, set, update } from "firebase/database";
import { database } from "./firebaseConfig";
import { recordLearnerMistakes } from "./learnerProfileService";
import { calculateTutorXp, updateUserProgress } from "./progressService";

const sessionPath = (uid, sessionId) =>
  `tutorSessions/${uid}/${sessionId}`;

const withTimeout = (promise, message, timeoutMs = 20000) =>
  new Promise((resolve, reject) => {
    const timeoutId = setTimeout(
      () => reject(new Error(message)),
      timeoutMs
    );
    Promise.resolve(promise).then(
      (value) => {
        clearTimeout(timeoutId);
        resolve(value);
      },
      (error) => {
        clearTimeout(timeoutId);
        reject(error);
      }
    );
  });

export const createTutorSession = (
  uid,
  topic,
  openingMessage,
  cefrLevel = "B1"
) => {
  if (!uid) {
    throw new Error("Bạn cần đăng nhập để lưu phiên Gia sư AI.");
  }

  const sessionsRef = ref(database, `tutorSessions/${uid}`);
  const sessionRef = push(sessionsRef);
  const openingRef = push(ref(database, `${sessionPath(uid, sessionRef.key)}/messages`));
  const timestamp = Date.now();
  const opening = {
    role: "model",
    text: openingMessage,
    timestamp,
  };

  const persistence = withTimeout(
    set(sessionRef, {
      topic,
      cefrLevel,
      status: "active",
      createdAt: timestamp,
      updatedAt: timestamp,
      messages: { [openingRef.key]: opening },
    }),
    "Không thể tạo phiên Gia sư AI trên Firebase. Vui lòng thử lại."
  );

  return {
    session: {
      id: sessionRef.key,
      topic,
      cefrLevel,
      status: "active",
      createdAt: timestamp,
      messages: [{ id: openingRef.key, ...opening }],
    },
    persistence,
  };
};

export const saveTutorSessionMessage = async (uid, sessionId, message) => {
  if (!uid || !sessionId) {
    throw new Error("Không tìm thấy phiên Gia sư AI cần lưu.");
  }

  const path = sessionPath(uid, sessionId);
  const sessionRef = ref(database, path);
  const snapshot = await withTimeout(
    get(sessionRef),
    "Kết nối Firebase quá lâu. Kiểm tra mạng rồi thử gửi lại."
  );
  if (!snapshot.exists()) {
    throw new Error("Không tìm thấy phiên luyện tập này.");
  }
  if (snapshot.val().status !== "active") return null;

  const messagesRef = ref(database, `${path}/messages`);
  const messageRef = push(messagesRef);
  const payload = {
    role: message.role,
    text: message.text,
    timestamp: message.timestamp || Date.now(),
    ...(typeof message.speechText === "string"
      ? { speechText: message.speechText }
      : {}),
  };
  const writeMessage = (currentSession) => {
    let firstUpdate = true;
    return runTransaction(sessionRef, (current) => {
      const session =
        current == null && firstUpdate ? currentSession : current;
      firstUpdate = false;
      if (!session || session.status !== "active") return;
      return {
        ...session,
        updatedAt: payload.timestamp,
        messages: {
          ...(session.messages || {}),
          [messageRef.key]: payload,
        },
      };
    });
  };
  const result = await withTimeout(
    writeMessage(snapshot.val()),
    "Lưu tin nhắn mất quá nhiều thời gian. Kiểm tra mạng rồi thử lại."
  );
  if (!result.committed) {
    const currentSnapshot = await withTimeout(
      get(sessionRef),
      "Kết nối Firebase quá lâu. Kiểm tra mạng rồi thử lại."
    );
    if (!currentSnapshot.exists()) {
      throw new Error("Không tìm thấy phiên luyện tập này.");
    }
    const current = currentSnapshot.val();
    if (current && current.status !== "active") return null;
    const retryResult = await withTimeout(
      writeMessage(current),
      "Lưu tin nhắn mất quá nhiều thời gian. Kiểm tra mạng rồi thử lại."
    );
    if (retryResult.committed) {
      return { id: messageRef.key, ...payload };
    }

    const verifiedSnapshot = await withTimeout(
      get(sessionRef),
      "Kết nối Firebase quá lâu. Kiểm tra mạng rồi thử lại."
    );
    if (!verifiedSnapshot.exists()) {
      throw new Error("Không tìm thấy phiên luyện tập này.");
    }
    if (verifiedSnapshot.val().status !== "active") return null;
    throw new Error("Không thể lưu tin nhắn Gia sư AI. Vui lòng thử lại.");
  }
  return { id: messageRef.key, ...payload };
};

export const updateTutorOpeningMessage = async (
  uid,
  sessionId,
  messageId,
  text
) => {
  const sessionRef = ref(database, sessionPath(uid, sessionId));
  await withTimeout(
    runTransaction(sessionRef, (current) => {
      if (!current || current.status !== "active") return;
      const messages = current.messages || {};
      if (Object.values(messages).some((message) => message.role === "user")) {
        return;
      }
      const opening = messages[messageId];
      if (!opening) return;

      return {
        ...current,
        messages: {
          ...messages,
          [messageId]: { ...opening, text },
        },
      };
    }),
    "Không thể cập nhật lời mở đầu từ AI."
  );
};

export const completeTutorSession = async (uid, sessionId) => {
  if (!uid || !sessionId) {
    throw new Error("Không tìm thấy phiên Gia sư AI cần kết thúc.");
  }

  const sessionRef = ref(database, sessionPath(uid, sessionId));
  const completedAt = Date.now();
  const completionPatch = {
    status: "completed",
    completedAt,
    updatedAt: completedAt,
  };
  const readSession = () =>
    withTimeout(
      get(sessionRef),
      "Kết nối Firebase quá lâu. Vui lòng thử lại."
    );
  const finishIfActive = (currentSession) => {
    let firstUpdate = true;
    return withTimeout(
      runTransaction(sessionRef, (current) => {
        const session =
          current == null && firstUpdate ? currentSession : current;
        firstUpdate = false;
        if (!session || session.status !== "active") return;
        return { ...session, ...completionPatch };
      }),
      "Không thể cập nhật phiên lên Firebase kịp thời. Kiểm tra mạng rồi thử lại."
    );
  };

  let snapshot = await readSession();
  if (!snapshot.exists()) {
    throw new Error("Không tìm thấy phiên luyện tập này.");
  }
  if (snapshot.val().status === "completed") return;
  if (snapshot.val().status !== "active") {
    throw new Error("Phiên luyện tập không còn ở trạng thái có thể kết thúc.");
  }

  let result = await finishIfActive(snapshot.val());
  if (!result.committed) {
    snapshot = await readSession();
    if (!snapshot.exists()) {
      throw new Error("Không tìm thấy phiên luyện tập này.");
    }
    if (snapshot.val().status === "completed") return;
    if (snapshot.val().status !== "active") {
      throw new Error("Phiên luyện tập không còn ở trạng thái có thể kết thúc.");
    }

    result = await finishIfActive(snapshot.val());
  }

  if (!result.committed) {
    snapshot = await readSession();
    if (!snapshot.exists()) {
      throw new Error("Không tìm thấy phiên luyện tập này.");
    }
    if (snapshot.val().status === "completed") return;
    if (snapshot.val().status !== "active") {
      throw new Error("Phiên luyện tập không còn ở trạng thái có thể kết thúc.");
    }

    await withTimeout(
      update(sessionRef, completionPatch),
      "Không thể cập nhật phiên lên Firebase kịp thời. Kiểm tra mạng rồi thử lại."
    );
    snapshot = await readSession();
    if (!snapshot.exists() || snapshot.val().status !== "completed") {
      throw new Error("Firebase chưa xác nhận phiên đã kết thúc. Vui lòng thử lại.");
    }
  }
};

export const saveTutorSessionAnalysis = async (uid, sessionId, analysis) => {
  const path = sessionPath(uid, sessionId);
  const snapshot = await withTimeout(
    get(ref(database, path)),
    "Kết nối Firebase quá lâu. Không thể lưu bản phân tích."
  );
  if (!snapshot.exists() || snapshot.val().status !== "completed") {
    throw new Error("Chỉ có thể lưu phân tích cho phiên đã kết thúc.");
  }

  await withTimeout(
    update(ref(database, path), { analysis }),
    "Lưu bản phân tích lên Firebase mất quá nhiều thời gian."
  );
  const sessionScore = Number(analysis?.overallScore);
  const persistenceTasks = [
    recordLearnerMistakes(
      uid,
      analysis.mistakes || [],
      `tutor-${sessionId}`
    ),
  ];
  if (Number.isFinite(sessionScore) && sessionScore >= 0 && sessionScore <= 10) {
    const cefrLevel = snapshot.val().cefrLevel || "A1";
    persistenceTasks.push(
      updateUserProgress(uid, calculateTutorXp(sessionScore, cefrLevel), {
        sourceId: `tutor-${sessionId}`,
        cefrLevel,
      })
    );
  }
  const results = await Promise.allSettled(persistenceTasks);
  const failedTask = results.find((result) => result.status === "rejected");
  if (failedTask) throw failedTask.reason;
};
