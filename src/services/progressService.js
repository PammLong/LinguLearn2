import { auth, database } from "./firebaseConfig";
import {
  ref,
  get,
  set,
  update,
  onValue,
  runTransaction,
  off,
} from "firebase/database";
import AsyncStorage from "@react-native-async-storage/async-storage";

const CEFR_XP_MULTIPLIERS = {
  A1: 1,
  A2: 1.2,
  B1: 1.5,
  B2: 1.8,
  C1: 2.2,
};

const dailyChallengeRequests = new Map();
const weeklyReportRequests = new Map();

export const getLocalDateKey = (date = new Date()) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const normalizeIndexedValues = (value) => {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== "object") return [];

  const keys = Object.keys(value);
  if (!keys.every((key) => /^(0|[1-9]\d*)$/.test(key))) return [];
  return keys
    .sort((first, second) => Number(first) - Number(second))
    .map((key) => value[key]);
};

const normalizeDailyChallenge = (value) => {
  if (!value || typeof value !== "object") return null;

  const questions = normalizeIndexedValues(value.questions).map((question) => {
    if (!question || typeof question !== "object" || Array.isArray(question)) {
      return null;
    }
    return {
      ...question,
      options: normalizeIndexedValues(question.options),
    };
  });
  if (
    questions.length !== 3 ||
    questions.some(
      (question) =>
        !question ||
        typeof question.prompt !== "string" ||
        !question.prompt.trim() ||
        question.options.length !== 4
    )
  ) {
    return null;
  }

  return { ...value, questions };
};

const awardDailyChallengeXp = async (uid, dateKey, cefrLevel) => {
  await updateUserProgress(uid, 30, {
    sourceId: `daily-challenge-${dateKey}`,
    cefrLevel,
  });
  await update(ref(database), {
    [`dailyChallenge/${uid}/${dateKey}/xpAwarded`]: true,
  });
};

const finalizeDailyChallenge = async (uid, dateKey, cefrLevel, challenge) => {
  if (!challenge.completed || challenge.xpAwarded === true) return challenge;
  await awardDailyChallengeXp(uid, dateKey, cefrLevel);
  return { ...challenge, xpAwarded: true };
};

export const getOrCreateDailyChallenge = async (
  uid,
  dateKey,
  cefrLevel,
  weakTopics,
  generateQuestions
) => {
  if (!uid || uid === "guest_user") return null;
  const requestKey = `${uid}:${dateKey}`;
  if (dailyChallengeRequests.has(requestKey)) {
    return dailyChallengeRequests.get(requestKey);
  }

  const request = (async () => {
    const challengeRef = ref(database, `dailyChallenge/${uid}/${dateKey}`);
    const existing = normalizeDailyChallenge((await get(challengeRef)).val());
    if (existing) {
      return finalizeDailyChallenge(uid, dateKey, cefrLevel, existing);
    }

    const questions = await generateQuestions(cefrLevel, weakTopics);
    if (!Array.isArray(questions) || questions.length !== 3) {
      throw new Error("Thử thách cần có đúng 3 câu hỏi.");
    }
    const challenge = {
      dateKey,
      cefrLevel,
      questions,
      completed: false,
      createdAt: Date.now(),
    };
    const transaction = await runTransaction(
      challengeRef,
      (current) => (normalizeDailyChallenge(current) ? undefined : challenge),
      { applyLocally: false }
    );
    const savedChallenge = normalizeDailyChallenge(transaction.snapshot.val());
    if (!savedChallenge) {
      throw new Error("Không thể lưu thử thách hôm nay. Vui lòng tải lại.");
    }
    return finalizeDailyChallenge(uid, dateKey, cefrLevel, savedChallenge);
  })();
  dailyChallengeRequests.set(requestKey, request);
  try {
    return await request;
  } finally {
    dailyChallengeRequests.delete(requestKey);
  }
};

export const completeDailyChallenge = async (
  uid,
  dateKey,
  cefrLevel,
  answers = [],
  fallbackChallenge = null
) => {
  if (!uid || uid === "guest_user") {
    throw new Error("Đăng nhập để lưu thử thách và nhận XP.");
  }
  const normalizedAnswers = normalizeIndexedValues(answers);
  if (
    normalizedAnswers.length !== 3 ||
    normalizedAnswers.some(
      (answer) => typeof answer !== "string" || !answer.trim()
    )
  ) {
    throw new Error("Hãy trả lời đủ 3 câu trước khi hoàn thành thử thách.");
  }

  const challengeRef = ref(database, `dailyChallenge/${uid}/${dateKey}`);
  const transaction = await runTransaction(
    challengeRef,
    (current) => {
      if (current?.completed === true) return;
      const currentChallenge = normalizeDailyChallenge(current);
      const fallback = normalizeDailyChallenge(fallbackChallenge);
      const savedChallenge = currentChallenge || fallback;
      if (!savedChallenge || savedChallenge.completed) return;
      return {
        ...(fallback || {}),
        ...savedChallenge,
        dateKey,
        cefrLevel:
          savedChallenge.cefrLevel || fallback?.cefrLevel || cefrLevel,
        answers: normalizedAnswers,
        completed: true,
        completedAt: Date.now(),
      };
    },
    { applyLocally: false }
  );
  const challenge = normalizeDailyChallenge(transaction.snapshot.val());
  if (!challenge || challenge.completed !== true) {
    throw new Error(
      "Không tìm thấy thử thách đã lưu. Hãy tải lại thử thách rồi thử lại."
    );
  }

  return finalizeDailyChallenge(
    uid,
    dateKey,
    challenge.cefrLevel || cefrLevel,
    challenge
  );
};

export const getOrCreateWeeklyReport = async (
  uid,
  weekKey,
  reportData,
  generateReport
) => {
  if (!uid || uid === "guest_user") {
    throw new Error("Đăng nhập để lưu báo cáo tiến độ tuần.");
  }
  const requestKey = `${uid}:${weekKey}`;
  if (weeklyReportRequests.has(requestKey)) {
    return weeklyReportRequests.get(requestKey);
  }

  const request = (async () => {
    const reportRef = ref(database, `weeklyReports/${uid}/${weekKey}`);
    const existing = (await get(reportRef)).val();
    if (existing?.report?.summary) return existing.report;

    const report = await generateReport(reportData);
    await set(reportRef, {
      report,
      generatedAt: Date.now(),
      ...reportData,
    });
    return report;
  })();
  weeklyReportRequests.set(requestKey, request);
  try {
    return await request;
  } finally {
    weeklyReportRequests.delete(requestKey);
  }
};

export const AVATAR_OPTIONS = [
  { id: "initial", label: "Chữ cái đầu", icon: null, unlockLabel: "Mặc định" },
  { id: "sparkles", label: "Tia sáng", icon: "sparkles-outline", unlockLabel: "Mặc định" },
  { id: "book", label: "Sách học", icon: "book-outline", unlockType: "level", minLevel: 2, unlockLabel: "Đạt Level 2" },
  { id: "rocket", label: "Tên lửa", icon: "rocket-outline", unlockType: "level", minLevel: 4, unlockLabel: "Đạt Level 4" },
  { id: "flame", label: "Ngọn lửa", icon: "flame-outline", unlockType: "streak", minStreak: 7, unlockLabel: "Chuỗi 7 ngày" },
  { id: "trophy", label: "Nhà vô địch", icon: "trophy-outline", unlockType: "weeklyRank1", unlockLabel: "Hạng 1 tuần" },
];

export const FRAME_OPTIONS = [
  { id: "default", label: "Cơ bản", borderColor: "#C7D2FE", bgColor: "#EEF2FF", badgeIcon: null, badgeColor: "#4F46E5", unlockLabel: "Mặc định" },
  { id: "indigo", label: "Chàm", borderColor: "#4F46E5", bgColor: "#EEF2FF", badgeIcon: "star", badgeColor: "#4F46E5", unlockType: "level", minLevel: 2, unlockLabel: "Đạt Level 2" },
  { id: "emerald", label: "Ngọc", borderColor: "#0D9488", bgColor: "#F0FDFA", badgeIcon: "ribbon", badgeColor: "#0D9488", unlockType: "level", minLevel: 4, unlockLabel: "Đạt Level 4" },
  { id: "amber", label: "Lửa vàng", borderColor: "#F59E0B", bgColor: "#FFFBEB", badgeIcon: "flame", badgeColor: "#D97706", unlockType: "streak", minStreak: 7, unlockLabel: "Chuỗi 7 ngày" },
  { id: "champion", label: "Vương miện", borderColor: "#D97706", bgColor: "#FEF3C7", badgeIcon: "trophy", badgeColor: "#B45309", unlockType: "weeklyRank1", unlockLabel: "Hạng 1 tuần" },
];

export const isCustomizationUnlocked = (item, stats = {}) => {
  if (!item?.unlockType) return true;
  if (item.unlockType === "level") {
    const accountLevel = Number(stats.accountLevel);
    return (
      Number.isFinite(accountLevel) &&
      accountLevel >= Math.max(1, Number(item.minLevel) || 1)
    );
  }
  if (item.unlockType === "streak") {
    const streakDays = Number(stats.streakDays);
    return (
      Number.isFinite(streakDays) &&
      streakDays >= Math.max(1, Number(item.minStreak) || 1)
    );
  }
  if (item.unlockType === "weeklyRank1") {
    return stats.achievements?.weeklyRank1 === true;
  }
  return false;
};

export const recordWeeklyRank1Achievement = async (uid) => {
  if (!uid || uid === "guest_user") return false;
  const achievementRef = ref(
    database,
    `userProgress/${uid}/achievements/weeklyRank1`
  );
  const snapshot = await get(achievementRef);
  if (snapshot.val() === true) return true;
  await update(ref(database), {
    [`userProgress/${uid}/achievements/weeklyRank1`]: true,
  });
  return true;
};

export const getCurrentISOWeekKey = (date = new Date()) => {
  const isoDate = new Date(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())
  );
  const weekday = isoDate.getUTCDay() || 7;
  isoDate.setUTCDate(isoDate.getUTCDate() + 4 - weekday);
  const isoYear = isoDate.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  const weekNumber = Math.ceil(
    ((isoDate.getTime() - yearStart.getTime()) / 86400000 + 1) / 7
  );
  return `${isoYear}-W${String(weekNumber).padStart(2, "0")}`;
};

export const calculateAccountLevelProgress = (totalXp = 0) => {
  let remainingXp = Math.max(0, Number(totalXp) || 0);
  let accountLevel = 1;
  let xpForNextLevel = 100;

  while (remainingXp >= xpForNextLevel) {
    remainingXp -= xpForNextLevel;
    accountLevel += 1;
    xpForNextLevel = 100 + (accountLevel - 1) * 50;
  }

  return { accountLevel, levelXp: remainingXp, xpForNextLevel };
};

const cefrMultiplier = (level) => CEFR_XP_MULTIPLIERS[level] || 1;

export const calculateQuizXp = (correctCount, cefrLevel) =>
  Math.round(Math.max(0, Number(correctCount) || 0) * 10 * cefrMultiplier(cefrLevel));

export const calculateTutorXp = (sessionScore, cefrLevel) =>
  Math.round(
    Math.max(0, Math.min(10, Number(sessionScore) || 0)) *
      3 *
      cefrMultiplier(cefrLevel)
  );

/**
 * Tính toán chuỗi ngày học liên tiếp (streakDays) dựa trên lastActive
 * @param {number|null} lastActive - Timestamp lần học trước (mili-giây)
 * @param {number} currentStreak - Số ngày streak hiện tại
 * @returns {number} Chuỗi ngày streak mới
 */
export const calculateStreak = (lastActive, currentStreak = 0) => {
  if (!lastActive) {
    return 1;
  }

  const nowDate = new Date();
  const lastDate = new Date(lastActive);

  // Chuẩn hóa về mốc đầu ngày (00:00:00) theo lịch địa phương để so sánh chính xác số ngày
  const nowDay = new Date(
    nowDate.getFullYear(),
    nowDate.getMonth(),
    nowDate.getDate()
  );
  const lastDay = new Date(
    lastDate.getFullYear(),
    lastDate.getMonth(),
    lastDate.getDate()
  );

  const diffTime = nowDay.getTime() - lastDay.getTime();
  const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24));

  if (diffDays === 0) {
    // Đã học trong ngày hôm nay: giữ nguyên streak (tối thiểu là 1)
    return currentStreak > 0 ? currentStreak : 1;
  } else if (diffDays === 1) {
    // Học nối tiếp từ ngày hôm qua: tăng thêm 1 ngày vào chuỗi
    return (currentStreak || 0) + 1;
  } else {
    // Bỏ lỡ từ 2 ngày trở lên: đứt chuỗi, bắt đầu lại từ ngày 1
    return 1;
  }
};

/**
 * Cộng XP trọn đời/tuần, duy trì cấp độ tài khoản và đồng bộ leaderboard.
 */
export const updateUserProgress = async (uid, earnedXp = 0, options = {}) => {
  try {
    if (!uid || uid === "guest_user") return null;

    const progressRef = ref(database, `userProgress/${uid}`);
    const currentWeekKey = getCurrentISOWeekKey();
    const sourceId = String(options.sourceId || "")
      .replace(/[.#$/\[\]]/g, "_")
      .slice(0, 100);

    const result = await runTransaction(progressRef, (currentData) => {
      const data = currentData || {};
      const newStreak = calculateStreak(data.lastActive, data.streakDays || 0);
      const currentXpSources =
        data.xpSources && typeof data.xpSources === "object"
          ? data.xpSources
          : {};
      const alreadyAwarded = sourceId
        ? currentXpSources[sourceId] === true
        : false;
      const xpToAdd = alreadyAwarded
        ? 0
        : Math.max(0, Math.round(Number(earnedXp) || 0));
      const totalXp = Math.max(
        0,
        Number(data.totalXp ?? data.totalScore) || 0
      ) + xpToAdd;
      const weeklyXpBase =
        data.weeklyXpWeekKey === currentWeekKey
          ? Math.max(0, Number(data.weeklyXp) || 0)
          : 0;
      const levelProgress = calculateAccountLevelProgress(totalXp);

      return {
        ...data,
        totalXp,
        totalScore: totalXp,
        accountLevel: levelProgress.accountLevel,
        weeklyXp: weeklyXpBase + xpToAdd,
        weeklyXpWeekKey: currentWeekKey,
        cefrLevel: options.cefrLevel || data.cefrLevel || "A1",
        streakDays: newStreak,
        lastActive: Date.now(),
        ...(sourceId
          ? {
              xpSources: alreadyAwarded
                ? currentXpSources
                : { ...currentXpSources, [sourceId]: true },
            }
          : {}),
      };
    });

    if (!result.committed) {
      throw new Error("Firebase chưa xác nhận cập nhật XP.");
    }

    const progress = result.snapshot.val() || {};
    const userSnapshot = await get(ref(database, `users/${uid}`));
    const userProfile = userSnapshot.val() || {};
    const displayName =
      userProfile.displayName ||
      options.displayName ||
      auth.currentUser?.displayName ||
      "Học viên LinguLearn";
    const leaderboardCefr =
      options.cefrLevel ||
      progress.cefrLevel ||
      userProfile.currentLevel ||
      "A1";
    const leaderboardEntry = {
      displayName,
      weeklyXp: Number(progress.weeklyXp) || 0,
      accountLevel: Number(progress.accountLevel) || 1,
      cefrLevel: leaderboardCefr,
      avatarId: userProfile.avatarId || "initial",
      frameId: userProfile.frameId || "default",
      updatedAt: Date.now(),
    };

    try {
      await update(ref(database), {
        [`weeklyLeaderboard/${currentWeekKey}/${uid}`]: leaderboardEntry,
      });
    } catch (error) {
      throw new Error(
        `Đã lưu XP nhưng chưa đồng bộ được bảng xếp hạng. Kiểm tra Firebase Rules cho weeklyLeaderboard. ${error.message || ""}`.trim()
      );
    }

    return progress;
  } catch (error) {
    console.warn("Lỗi khi cập nhật XP người dùng:", error);
    throw error;
  }
};

/**
 * 2. Lắng nghe tiến độ người dùng theo thời gian thực (Realtime Listener)
 * 
 * @param {string} uid - ID người dùng
 * @param {function(object): void} callback - Nhận dữ liệu { totalScore, streakDays, lastActive }
 * @returns {function(): void} Hàm hủy lắng nghe (unsubscribe)
 */
export const subscribeToUserProgress = (uid, callback) => {
  if (!uid || uid === "guest_user") {
    callback({
      totalXp: 0,
      totalScore: 0,
      weeklyXp: 0,
      accountLevel: 1,
      streakDays: 0,
      lastActive: null,
    });
    return () => {};
  }

  const progressRef = ref(database, `userProgress/${uid}`);

  const unsubscribe = onValue(
    progressRef,
    (snapshot) => {
      if (!snapshot.exists()) {
        callback({
          totalXp: 0,
          totalScore: 0,
          weeklyXp: 0,
          accountLevel: 1,
          levelXp: 0,
          xpForNextLevel: 100,
          streakDays: 0,
          lastActive: null,
        });
        return;
      }

      const val = snapshot.val() || {};
      const currentWeekKey = getCurrentISOWeekKey();
      const totalXp = Math.max(0, Number(val.totalXp ?? val.totalScore) || 0);
      const levelProgress = calculateAccountLevelProgress(totalXp);
      const weeklyProgressIsStale =
        val.weeklyXpWeekKey !== currentWeekKey;
      callback({
        ...val,
        totalXp,
        totalScore: totalXp,
        accountLevel: levelProgress.accountLevel,
        levelXp: levelProgress.levelXp,
        xpForNextLevel: levelProgress.xpForNextLevel,
        weeklyXp: weeklyProgressIsStale ? 0 : Number(val.weeklyXp) || 0,
        weeklyXpWeekKey: currentWeekKey,
        streakDays: Number(val.streakDays) || 0,
        lastActive: val.lastActive || null,
        quizzesCompleted: val.quizzesCompleted || 0,
      });
      if (weeklyProgressIsStale) {
        runTransaction(progressRef, (currentData) => {
          if (!currentData || currentData.weeklyXpWeekKey === currentWeekKey) {
            return;
          }
          return {
            ...currentData,
            weeklyXp: 0,
            weeklyXpWeekKey: currentWeekKey,
          };
        }, { applyLocally: false }).catch((error) => {
          console.warn("Không thể reset XP tuần:", error);
        });
      }
    },
    (error) => {
      console.warn("Lỗi khi lắng nghe userProgress:", error);
    }
  );

  return () => {
    if (typeof unsubscribe === "function") {
      unsubscribe();
    } else {
      off(progressRef);
    }
  };
};

export const subscribeToLearningStats = (uid, callback, onError) => {
  const emptyStats = {
    totalXp: 0,
    accountLevel: 1,
    levelXp: 0,
    xpForNextLevel: 100,
    streakDays: 0,
    completedCount: 0,
    achievements: {},
  };

  if (!uid) {
    callback(emptyStats);
    return () => {};
  }

  if (uid === "guest_user") {
    let active = true;
    AsyncStorage.getItem(`lingulearn:quiz-history:${uid}`)
      .then((rawHistory) => {
        if (!active) return;
        const history = rawHistory ? JSON.parse(rawHistory) : [];
        callback({
          ...emptyStats,
          completedCount: Array.isArray(history) ? history.length : 0,
        });
      })
      .catch((error) => {
        if (active && typeof onError === "function") onError(error);
      });
    return () => {
      active = false;
    };
  }

  const progressRef = ref(database, `userProgress/${uid}`);
  const exercisesRef = ref(database, `exercises/${uid}`);
  const tutorSessionsRef = ref(database, `tutorSessions/${uid}`);
  const readySources = new Set();
  let progress = emptyStats;
  let completedQuizCount = 0;
  let completedTutorCount = 0;

  const emitStats = (source) => {
    readySources.add(source);
    if (readySources.size < 3) return;
    const levelProgress = calculateAccountLevelProgress(progress.totalXp);
    callback({
      totalXp: progress.totalXp,
      accountLevel: levelProgress.accountLevel,
      levelXp: levelProgress.levelXp,
      xpForNextLevel: levelProgress.xpForNextLevel,
      streakDays: progress.streakDays,
      completedCount: completedQuizCount + completedTutorCount,
      achievements: progress.achievements || {},
    });
  };

  const unsubscribeProgress = onValue(
    progressRef,
    (snapshot) => {
      const value = snapshot.val() || {};
      const currentWeekKey = getCurrentISOWeekKey();
      progress = {
        totalXp: Math.max(0, Number(value.totalXp ?? value.totalScore) || 0),
        streakDays: Number(value.streakDays) || 0,
        achievements:
          value.achievements && typeof value.achievements === "object"
            ? value.achievements
            : {},
      };
      emitStats("progress");
      if (value.weeklyXpWeekKey !== currentWeekKey) {
        runTransaction(
          progressRef,
          (currentData) => {
            if (
              !currentData ||
              currentData.weeklyXpWeekKey === currentWeekKey
            ) {
              return;
            }
            return {
              ...currentData,
              weeklyXp: 0,
              weeklyXpWeekKey: currentWeekKey,
            };
          },
          { applyLocally: false }
        ).catch((error) => {
          if (typeof onError === "function") onError(error);
          else console.warn("Không thể reset XP tuần:", error);
        });
      }
    },
    onError
  );
  const unsubscribeExercises = onValue(
    exercisesRef,
    (snapshot) => {
      const exercises = snapshot.val() || {};
      completedQuizCount = Object.keys(exercises).length;
      emitStats("exercises");
    },
    onError
  );
  const unsubscribeTutorSessions = onValue(
    tutorSessionsRef,
    (snapshot) => {
      const sessions = snapshot.val() || {};
      completedTutorCount = Object.values(sessions).filter(
        (session) => session?.status === "completed"
      ).length;
      emitStats("tutorSessions");
    },
    onError
  );

  return () => {
    unsubscribeProgress();
    unsubscribeExercises();
    unsubscribeTutorSessions();
  };
};

export const subscribeToWeeklyLeaderboard = (weekKey, callback, onError) => {
  if (!weekKey) {
    callback([]);
    return () => {};
  }

  const leaderboardRef = ref(database, `weeklyLeaderboard/${weekKey}`);
  return onValue(
    leaderboardRef,
    (snapshot) => {
      const entries = snapshot.val() || {};
      const topEntries = Object.entries(entries)
        .map(([uid, entry]) => ({
          uid,
          displayName: entry?.displayName || "Học viên LinguLearn",
          weeklyXp: Math.max(0, Number(entry?.weeklyXp) || 0),
          accountLevel: Math.max(1, Number(entry?.accountLevel) || 1),
          cefrLevel: entry?.cefrLevel || "A1",
          avatarId: entry?.avatarId || "initial",
          frameId: entry?.frameId || "default",
          updatedAt: Number(entry?.updatedAt) || 0,
        }))
        .sort(
          (first, second) =>
            second.weeklyXp - first.weeklyXp ||
            first.displayName.localeCompare(second.displayName)
        )
        .slice(0, 3);
      const currentUid = auth.currentUser?.uid;
      if (
        currentUid &&
        topEntries[0]?.uid === currentUid &&
        topEntries[0]?.weeklyXp > 0
      ) {
        recordWeeklyRank1Achievement(currentUid).catch((error) => {
          if (typeof onError === "function") {
            onError(error);
          } else {
            console.warn("Không thể lưu thành tích hạng nhất tuần:", error);
          }
        });
      }
      callback(topEntries);
    },
    onError
  );
};

/**
 * 3. Lắng nghe danh sách tối đa 5 bài trắc nghiệm gần nhất
 * 
 * @param {string} uid - ID người dùng
 * @param {function(Array): void} callback - Nhận mảng 5 bài tập gần nhất được sắp xếp mới ➔ cũ
 * @returns {function(): void} Hàm hủy lắng nghe (unsubscribe)
 */
export const subscribeToRecentExercises = (uid, callback, onError) => {
  if (!uid) {
    callback([]);
    return () => {};
  }

  const exercisesRef = ref(database, `exercises/${uid}`);
  const localKey = `lingulearn:quiz-history:${uid}`;

  let firebaseList = [];
  let localList = [];

  const emitRecentExercises = () => {
    const merged = new Map();
    [...localList, ...firebaseList].forEach((exercise) => {
      if (exercise?.id) {
        merged.set(exercise.id, exercise);
      }
    });

    const list = Array.from(merged.values()).sort(
      (a, b) => (b.timestamp || 0) - (a.timestamp || 0)
    );
    callback(list.slice(0, 5));
  };

  const loadLocalHistory = async () => {
    try {
      const rawHistory = await AsyncStorage.getItem(localKey);
      localList = rawHistory ? JSON.parse(rawHistory) : [];
    } catch (error) {
      console.warn("Không thể đọc lịch sử bài tập cục bộ:", error);
      localList = [];
    }
    emitRecentExercises();
  };

  loadLocalHistory();

  let unsubscribe;
  if (uid !== "guest_user") {
    unsubscribe = onValue(
      exercisesRef,
      (snapshot) => {
        if (!snapshot.exists()) {
          firebaseList = [];
        } else {
          const rawData = snapshot.val() || {};
          firebaseList = Object.keys(rawData).map((key) => ({
            id: key,
            ...rawData[key],
          }));
        }
        emitRecentExercises();
      },
      (error) => {
        console.warn("Lỗi khi lắng nghe exercises gần nhất:", error);
        if (typeof onError === "function") onError(error);
      }
    );
  }

  return () => {
    if (typeof unsubscribe === "function") {
      unsubscribe();
    } else {
      off(exercisesRef);
    }
  };
};

