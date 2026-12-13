import { database } from "./firebaseConfig";
import { ref, push, set } from "firebase/database";
import { calculateQuizXp, updateUserProgress } from "./progressService";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  generateExercises,
  gradeQuizTranslations,
} from "./llmService";
import { recordLearnerMistakes } from "./learnerProfileService";

const normalizeText = (value) =>
  String(value || "")
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/\s+/g, " ")
    .trim();

const hideFillInBlankAnswer = (prompt, answers) => {
  for (const answer of answers) {
    const normalizedAnswer = String(answer || "").trim();
    if (!normalizedAnswer) continue;

    const escapedAnswer = normalizedAnswer.replace(
      /[.*+?^${}()|[\]\\]/g,
      "\\$&"
    );
    const answerPattern = new RegExp(
      `(^|[^A-Za-z0-9])${escapedAnswer}(?=$|[^A-Za-z0-9])`,
      "i"
    );
    if (answerPattern.test(prompt)) {
      return prompt.replace(answerPattern, "$1___");
    }
  }
  return prompt;
};

const normalizeQuestion = (question, index) => {
  if (!question || typeof question !== "object" || Array.isArray(question)) {
    throw new Error(`Câu hỏi ${index + 1} không đúng định dạng.`);
  }
  const type = question.type || "multiple_choice";
  if (
    !["multiple_choice", "fill_in_blank", "translation_en_vi"].includes(type)
  ) {
    throw new Error(`Câu ${index + 1} có dạng không được hỗ trợ.`);
  }

  let prompt = String(question.prompt || question.question || "").trim();
  const options = Array.isArray(question.options)
    ? question.options.filter((option) => typeof option === "string")
    : [];
  const oldCorrectIndex =
    Number.isInteger(question.correctIndex) && question.correctIndex >= 0
      ? question.correctIndex
      : question.correctAnswerIndex;
  const correctAnswer = String(
    question.correctAnswer ||
      (Number.isInteger(oldCorrectIndex) ? options[oldCorrectIndex] : "") ||
      ""
  ).trim();
  const acceptedAnswers = Array.isArray(question.acceptedAnswers)
    ? question.acceptedAnswers.filter(
        (answer) => typeof answer === "string" && answer.trim()
      )
    : [];
  const mistakeType = [
    "subject_verb_agreement",
    "verb_tense",
    "article_preposition",
    "word_form_order",
    "vocabulary",
    "other",
  ].includes(question.mistakeType)
    ? question.mistakeType
    : "other";

  if (!prompt) {
    throw new Error(`Câu ${index + 1} không có nội dung.`);
  }
  if (!correctAnswer) {
    throw new Error(`Câu ${index + 1} không có đáp án chuẩn.`);
  }
  if (type === "multiple_choice") {
    if (options.length !== 4) {
      throw new Error(`Câu trắc nghiệm ${index + 1} phải có đúng 4 lựa chọn.`);
    }
    const correctOption = options.find(
      (option) => normalizeText(option) === normalizeText(correctAnswer)
    );
    if (!correctOption) {
      throw new Error(`Đáp án chuẩn câu ${index + 1} không nằm trong lựa chọn.`);
    }
  }
  if (type === "fill_in_blank") {
    if (!/_{3,}/.test(prompt)) {
      prompt = hideFillInBlankAnswer(prompt, [correctAnswer, ...acceptedAnswers]);
    }
    if (!/_{3,}/.test(prompt)) {
      const error = new Error(
        `Câu điền từ ${index + 1} cần có chỗ trống dạng ___.`
      );
      error.code = "MISSING_FILL_IN_BLANK_MARKER";
      throw error;
    }
    prompt = prompt.replace(/_{3,}/g, "___");
  }

  return {
    id: String(question.id || `question-${index + 1}`),
    type,
    prompt,
    hint: typeof question.hint === "string" ? question.hint.trim() : "",
    options: type === "multiple_choice" ? options : [],
    correctAnswer,
    acceptedAnswers,
    mistakeType,
    explanation:
      typeof question.explanation === "string" ? question.explanation.trim() : "",
  };
};

export const generateAdaptiveQuiz = async (
  targetLanguage = "English",
  level = "B1",
  topic = "Grammar & Vocabulary",
  mistakesContext = [],
  numQuestions = 5,
  questionMode = "mixed"
) => {
  try {
    const generationOptions = {
      targetLanguage,
      cefrLevel: level,
      topic,
      mistakesContext,
      numQuestions,
      questionMode,
    };
    let questionsArray = await generateExercises(generationOptions);
    let normalizedQuestions;
    try {
      normalizedQuestions = questionsArray.map(normalizeQuestion);
    } catch (error) {
      if (error.code !== "MISSING_FILL_IN_BLANK_MARKER") throw error;

      questionsArray = await generateExercises({
        ...generationOptions,
        validationFeedback:
          "Ở lần trước, ít nhất một câu fill_in_blank bị thiếu chuỗi ___ trong prompt. Hãy đảm bảo mọi câu dạng này có đúng chuỗi ___ hiển thị trực tiếp trong prompt, không viết đáp án vào chỗ trống.",
      });
      try {
        normalizedQuestions = questionsArray.map(normalizeQuestion);
      } catch (retryError) {
        if (retryError.code !== "MISSING_FILL_IN_BLANK_MARKER") {
          throw retryError;
        }
        throw new Error(
          "AI chưa tạo được câu điền từ đúng định dạng sau khi thử lại. Vui lòng tạo đề mới."
        );
      }
    }
    if (
      !["mixed", "weakness_review"].includes(questionMode) &&
      normalizedQuestions.some((question) => question.type !== questionMode)
    ) {
      throw new Error("Đề AI trả về không đúng dạng đã chọn. Vui lòng tạo lại.");
    }
    if (
      ["mixed", "weakness_review"].includes(questionMode) &&
      numQuestions >= 3 &&
      !["multiple_choice", "fill_in_blank", "translation_en_vi"].every(
        (type) => normalizedQuestions.some((question) => question.type === type)
      )
    ) {
      throw new Error(
        "Đề hỗn hợp cần có đủ trắc nghiệm, điền từ và dịch nghĩa. Vui lòng tạo lại."
      );
    }

    return normalizedQuestions.map((question, index) => ({
      ...question,
      id: `${question.id}-${index + 1}`,
      topic,
      level,
    }));
  } catch (error) {
    console.error("Lỗi trong generateAdaptiveQuiz:", error);
    throw error;
  }
};

export { gradeQuizTranslations };

/**
 * Lưu kết quả bài làm vào Firebase Realtime Database.
 * Nhánh lưu trữ: exercises/${uid}; tiến độ được cộng vào userProgress/${uid}.
 */
export const saveQuizResult = async (uid, resultData) => {
  try {
    if (!uid) {
      throw new Error("Thiếu tham số 'uid' khi lưu kết quả bài tập.");
    }

    const exercisesRef = ref(database, `exercises/${uid}`);
    const newExerciseRef = push(exercisesRef);

    const payload = {
      type: resultData.type || "adaptive_quiz",
      targetLanguage: resultData.targetLanguage || "English",
      level: resultData.level || "B1",
      topic: resultData.topic || "Grammar & Vocabulary",
      score: typeof resultData.score === "number" ? resultData.score : 0,
      totalQuestions:
        typeof resultData.totalQuestions === "number"
          ? resultData.totalQuestions
          : 5,
      timestamp: Date.now(),
      ...(typeof resultData.durationMs === "number"
        ? { durationMs: resultData.durationMs }
        : {}),
      ...(Array.isArray(resultData.questions)
        ? { questions: resultData.questions }
        : {}),
      ...(resultData.answers ? { answers: resultData.answers } : {}),
      ...(Array.isArray(resultData.evaluations)
        ? { evaluations: resultData.evaluations }
        : {}),
    };

    const localKey = `lingulearn:quiz-history:${uid}`;
    try {
      const rawHistory = await AsyncStorage.getItem(localKey);
      const history = rawHistory ? JSON.parse(rawHistory) : [];
      const localPayload = { id: newExerciseRef.key, ...payload };
      await AsyncStorage.setItem(
        localKey,
        JSON.stringify([localPayload, ...history].slice(0, 20))
      );
    } catch (storageError) {
      console.warn("Không thể lưu lịch sử bài tập cục bộ:", storageError);
    }

    await set(newExerciseRef, payload);
    const incorrectAnswers = Object.values(resultData.answers || {})
      .filter((answer) => answer && answer.isCorrect === false)
      .map((answer) => ({
        type: answer.mistakeType || "other",
        original: answer.userAnswer,
        correction: answer.referenceAnswer || answer.correctAnswer,
        explanation: answer.feedback,
      }));
    const evaluations = Array.isArray(resultData.evaluations)
      ? resultData.evaluations
      : Object.values(resultData.answers || {});
    const correctCount = evaluations.filter(
      (answer) => answer?.isCorrect === true
    ).length;
    const earnedXp = calculateQuizXp(
      correctCount,
      resultData.cefrLevel || payload.level
    );

    if (uid && uid !== "guest_user") {
      const progressTasks = [
        recordLearnerMistakes(
          uid,
          incorrectAnswers,
          `quiz-${newExerciseRef.key}`
        ),
        updateUserProgress(uid, earnedXp, {
          sourceId: `quiz-${newExerciseRef.key}`,
          cefrLevel: resultData.cefrLevel || payload.level,
          displayName: resultData.displayName,
        }),
      ];
      const progressResults = await Promise.allSettled(progressTasks);
      const failedTask = progressResults.find(
        (task) => task.status === "rejected"
      );
      if (failedTask) throw failedTask.reason;
    }

    return {
      id: newExerciseRef.key,
      ...payload,
    };
  } catch (error) {
    console.error("Lỗi khi lưu kết quả bài tập (saveQuizResult):", error);
    throw error;
  }
};
