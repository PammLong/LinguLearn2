import { onValue, ref, runTransaction, update } from "firebase/database";
import { database } from "./firebaseConfig";

export const CEFR_LEVEL_IDS = ["A1", "A2", "B1", "B2", "C1"];

export const MISTAKE_TYPE_LABELS = {
  subject_verb_agreement: "Hòa hợp chủ-vị",
  verb_tense: "Thì động từ",
  article_preposition: "Mạo từ / giới từ",
  word_form_order: "Dạng từ / trật tự từ",
  vocabulary: "Từ vựng",
  other: "Lỗi khác",
};

const normalizeMistakeType = (type) =>
  Object.prototype.hasOwnProperty.call(MISTAKE_TYPE_LABELS, type)
    ? type
    : "other";

export const saveLearnerCefrLevel = async (uid, cefrLevel) => {
  if (!uid) throw new Error("Không tìm thấy tài khoản để lưu cấp độ.");
  if (!CEFR_LEVEL_IDS.includes(cefrLevel)) {
    throw new Error("Cấp độ CEFR không hợp lệ.");
  }

  await update(ref(database), {
    [`users/${uid}/currentLevel`]: cefrLevel,
    [`userProgress/${uid}/cefrLevel`]: cefrLevel,
  });
};

export const subscribeToLearnerMistakeProfile = (uid, callback, onError) => {
  if (!uid || uid === "guest_user") {
    callback({ counts: {}, examples: {} });
    return () => {};
  }

  return onValue(
    ref(database, `userProgress/${uid}/mistakeProfile`),
    (snapshot) => callback(snapshot.val() || { counts: {}, examples: {} }),
    onError
  );
};

export const recordLearnerMistakes = async (uid, mistakes, sourceId) => {
  if (!uid || uid === "guest_user" || !Array.isArray(mistakes) || !mistakes.length) {
    return;
  }

  const safeSourceId = String(sourceId || "")
    .replace(/[.#$/\[\]]/g, "_")
    .slice(0, 100);
  if (!safeSourceId) {
    throw new Error("Thiếu mã nguồn để ghi nhận lỗi học tập.");
  }

  const normalizedMistakes = mistakes
    .filter((mistake) => mistake && typeof mistake === "object")
    .map((mistake) => ({
      type: normalizeMistakeType(mistake.type),
      original: String(mistake.original || mistake.prompt || "").trim(),
      correction: String(
        mistake.correction || mistake.correctAnswer || ""
      ).trim(),
      explanation: String(mistake.explanation || mistake.feedback || "").trim(),
    }))
    .filter((mistake) => mistake.original || mistake.correction);

  if (!normalizedMistakes.length) return;

  await runTransaction(
    ref(database, `userProgress/${uid}/mistakeProfile`),
    (currentProfile) => {
      const profile = currentProfile || {};
      const sources = profile.sources || {};
      if (sources[safeSourceId]) return;

      const counts = { ...(profile.counts || {}) };
      const examples = { ...(profile.examples || {}) };
      const recentSources = Object.keys(sources).slice(-99);
      normalizedMistakes.forEach((mistake) => {
        counts[mistake.type] = (Number(counts[mistake.type]) || 0) + 1;
        const typeExamples = Array.isArray(examples[mistake.type])
          ? examples[mistake.type]
          : [];
        examples[mistake.type] = [
          {
            ...mistake,
            timestamp: Date.now(),
          },
          ...typeExamples,
        ].slice(0, 3);
      });

      return {
        counts,
        examples,
        sources: Object.fromEntries(
          [...recentSources, safeSourceId].map((id) => [id, true])
        ),
        updatedAt: Date.now(),
      };
    },
    { applyLocally: false }
  );
};

export const resolveLearnerMistake = async (uid, type, sourceId) => {
  if (!uid || uid === "guest_user") return;
  const mistakeType = normalizeMistakeType(type);
  const safeSourceId = String(sourceId || "")
    .replace(/[.#$/\[\]]/g, "_")
    .slice(0, 100);
  if (!safeSourceId) {
    throw new Error("Thiếu mã nguồn để cập nhật lỗi đã ôn tập.");
  }

  await runTransaction(
    ref(database, `userProgress/${uid}/mistakeProfile`),
    (currentProfile) => {
      const profile = currentProfile || {};
      const reviewSources =
        profile.reviewSources && typeof profile.reviewSources === "object"
          ? profile.reviewSources
          : {};
      if (reviewSources[safeSourceId]) return;

      const counts = { ...(profile.counts || {}) };
      const currentCount = Number(counts[mistakeType]) || 0;
      if (currentCount <= 0) return;

      counts[mistakeType] = currentCount - 1;
      const recentSources = Object.keys(reviewSources).slice(-99);
      return {
        ...profile,
        counts,
        reviewSources: Object.fromEntries(
          [...recentSources, safeSourceId].map((id) => [id, true])
        ),
        updatedAt: Date.now(),
      };
    },
    { applyLocally: false }
  );
};
