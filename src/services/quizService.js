import { database } from "./firebaseConfig";
import { ref, push, set } from "firebase/database";
import { calculateQuizXp, updateUserProgress } from "./progressService";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { gradeQuizTranslations } from "./llmService";
import { recordLearnerMistakes } from "./learnerProfileService";

const GEMINI_MODEL = "gemini-3.5-flash-lite";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const extractBalancedJsonObjects = (text) => {
  const objects = [];
  let depth = 0;
  let inString = false;
  let escaped = false;
  let start = -1;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === "{") {
      if (depth === 0) start = i;
      depth += 1;
    } else if (ch === "}") {
      depth -= 1;
      if (depth === 0 && start !== -1) {
        try {
          const obj = JSON.parse(text.slice(start, i + 1));
          if (obj && typeof obj === "object" && (obj.prompt || obj.question)) {
            objects.push(obj);
          }
        } catch {
          // ignore malformed fragment
        }
        start = -1;
      }
    }
  }
  return objects;
};

const safeParseQuizJson = (rawText) => {
  const cleaned = String(rawText || "")
    .replace(/```json/gi, "")
    .replace(/```/g, "")
    .trim();

  const tryParse = (candidate) => {
    try {
      return JSON.parse(candidate);
    } catch {
      return JSON.parse(candidate.replace(/,\s*([}\]])/g, "$1"));
    }
  };

  let parsed = null;
  try {
    parsed = tryParse(cleaned);
  } catch {
    const firstObj = cleaned.indexOf("{");
    const lastObj = cleaned.lastIndexOf("}");
    const firstArr = cleaned.indexOf("[");
    const lastArr = cleaned.lastIndexOf("]");

    const candidates = [];
    if (firstArr >= 0 && lastArr > firstArr) {
      candidates.push(cleaned.slice(firstArr, lastArr + 1));
    }
    if (firstObj >= 0 && lastObj > firstObj) {
      candidates.push(cleaned.slice(firstObj, lastObj + 1));
    }

    for (const candidate of candidates) {
      try {
        parsed = tryParse(candidate);
        break;
      } catch {
        // try next candidate
      }
    }

    if (!parsed) {
      const recovered = extractBalancedJsonObjects(cleaned);
      if (recovered.length > 0) {
        return recovered;
      }
      const err = new Error("Phản hồi AI không đúng định dạng. Vui lòng thử lại.");
      err.code = "INVALID_QUIZ_JSON";
      throw err;
    }
  }

  const questions = Array.isArray(parsed)
    ? parsed
    : parsed && Array.isArray(parsed.questions)
      ? parsed.questions
      : null;
  if (!questions) {
    const err = new Error("Phản hồi AI không đúng định dạng. Vui lòng thử lại.");
    err.code = "INVALID_QUIZ_JSON";
    throw err;
  }
  return questions;
};

const getQuizCefrGuidance = (level) => {
  const map = {
    A1: "Use simple everyday words and short one-clause sentences.",
    A2: "Use practical everyday vocabulary and clear, short sentences (avoid complex nested clauses).",
    B1: "Use natural everyday language and moderate sentence length.",
    B2: "Use varied B2 vocabulary and natural structures, keeping question prompts and explanations concise.",
    C1: "Use precise C1 language while keeping prompts and explanations concise.",
  };
  return map[level] || map.B1;
};

const FALLBACK_QUESTIONS_BY_LEVEL = {
  A1: [
    { prompt: "I ___ a student.", options: ["am", "is", "are", "be"], correctAnswer: "am", explanation: "I đi với động từ to be am." },
    { prompt: "She ___ apples.", options: ["like", "likes", "liking", "is like"], correctAnswer: "likes", explanation: "She là ngôi thứ ba số ít, động từ thêm -s." },
    { prompt: "They ___ football every weekend.", options: ["plays", "playing", "play", "is play"], correctAnswer: "play", explanation: "They đi với động từ nguyên mẫu." },
    { prompt: "There ___ a book on the table.", options: ["are", "is", "be", "were"], correctAnswer: "is", explanation: "Danh từ số ít dùng there is." },
    { prompt: "We ___ breakfast at seven.", options: ["has", "having", "have", "is have"], correctAnswer: "have", explanation: "We đi với động từ have." },
  ],
  A2: [
    { prompt: "Yesterday, we ___ to the museum.", options: ["go", "went", "gone", "going"], correctAnswer: "went", explanation: "Yesterday thường dùng thì quá khứ đơn." },
    { prompt: "This bag is ___ than that one.", options: ["cheap", "cheapest", "cheaper", "more cheap"], correctAnswer: "cheaper", explanation: "Tính từ ngắn dùng dạng so sánh hơn -er." },
    { prompt: "There isn't ___ milk in the fridge.", options: ["many", "some", "any", "a few"], correctAnswer: "any", explanation: "Any thường dùng trong câu phủ định." },
    { prompt: "My brother ___ in this town last year.", options: ["lives", "lived", "live", "living"], correctAnswer: "lived", explanation: "Last year diễn tả thời điểm quá khứ." },
    { prompt: "I'm going to stay home ___ it is raining.", options: ["because", "but", "so", "or"], correctAnswer: "because", explanation: "Because nối hành động với nguyên nhân." },
  ],
  B1: [
    { prompt: "She has worked here ___ 2022.", options: ["for", "since", "during", "from"], correctAnswer: "since", explanation: "Since đi với mốc thời gian bắt đầu." },
    { prompt: "If I ___ more time, I would learn Italian.", options: ["have", "had", "will have", "would have"], correctAnswer: "had", explanation: "Câu điều kiện loại hai dùng quá khứ đơn ở mệnh đề if." },
    { prompt: "The meeting ___ until next Monday.", options: ["has postponed", "has been postponed", "postponed", "is postponing"], correctAnswer: "has been postponed", explanation: "Câu bị động hiện tại hoàn thành dùng has been + quá khứ phân từ." },
    { prompt: "He asked me where I ___.", options: ["live", "do live", "lived", "will live"], correctAnswer: "lived", explanation: "Câu tường thuật lùi thì từ hiện tại về quá khứ." },
    { prompt: "We arrived late ___ the heavy traffic.", options: ["although", "because of", "despite", "however"], correctAnswer: "because of", explanation: "Because of đứng trước cụm danh từ chỉ nguyên nhân." },
  ],
  B2: [
    { prompt: "Hardly ___ the train when it began to move.", options: ["I had reached", "had I reached", "I reached", "did I reach"], correctAnswer: "had I reached", explanation: "Hardly đứng đầu câu yêu cầu đảo ngữ với trợ động từ." },
    { prompt: "The proposal was rejected, ___ its potential benefits.", options: ["although", "despite", "because", "whereas"], correctAnswer: "despite", explanation: "Despite đi với cụm danh từ." },
    { prompt: "If she had taken the earlier flight, she ___ here now.", options: ["would be", "will be", "would have been", "is"], correctAnswer: "would be", explanation: "Đây là câu điều kiện hỗn hợp: quá khứ ảnh hưởng hiện tại." },
    { prompt: "The report, ___ was published yesterday, received praise.", options: ["that", "what", "which", "who"], correctAnswer: "which", explanation: "Which thay cho vật trong mệnh đề quan hệ không xác định." },
    { prompt: "His explanation was clear and ___ with evidence.", options: ["supported", "supporting", "support", "supportive"], correctAnswer: "supported", explanation: "Cấu trúc song song dùng tính từ phân từ supported." },
  ],
  C1: [
    { prompt: "Not until the data was reviewed ___ the error.", options: ["we noticed", "did we notice", "we had noticed", "noticed we"], correctAnswer: "did we notice", explanation: "Not until đầu câu cần đảo ngữ với did." },
    { prompt: "Her argument is persuasive, but it does not ___ scrutiny.", options: ["withstand", "overcome", "sustain to", "endure with"], correctAnswer: "withstand", explanation: "Withstand scrutiny là kết hợp từ tự nhiên, nghĩa là đứng vững trước sự xem xét." },
    { prompt: "The committee recommended that the proposal ___ revised.", options: ["is", "was", "be", "has been"], correctAnswer: "be", explanation: "Sau recommend that dùng giả định thức với động từ nguyên mẫu." },
    { prompt: "So compelling ___ that the audience remained silent.", options: ["was her account", "her account was", "did her account", "her account did"], correctAnswer: "was her account", explanation: "So + tính từ đầu câu dùng đảo ngữ." },
    { prompt: "The findings are significant, albeit ___ in scope.", options: ["limited", "limiting", "limit", "limitation"], correctAnswer: "limited", explanation: "Albeit có thể theo sau bởi tính từ hoặc cụm tính từ." },
  ],
};

const createFallbackQuestions = (level, topic, count) => {
  const safeLevel = FALLBACK_QUESTIONS_BY_LEVEL[level]
    ? level
    : "B1";
  const bank = FALLBACK_QUESTIONS_BY_LEVEL[safeLevel];
  return Array.from({ length: count }, (_, index) => {
    const question = bank[index % bank.length];
    return {
      id: `fallback-${safeLevel}-${index + 1}`,
      type: "multiple_choice",
      prompt: question.prompt,
      hint: "",
      options: question.options,
      correctAnswer: question.correctAnswer,
      acceptedAnswers: [],
      mistakeType: "other",
      explanation: question.explanation,
      topic,
      level: safeLevel,
      isFallback: true,
    };
  });
};

const requestQuizQuestions = async ({
  targetLanguage = "English",
  cefrLevel = "B1",
  topic = "Grammar & Vocabulary",
  mistakesContext = [],
  numQuestions = 5,
  questionMode = "mixed",
  validationFeedback = "",
}) => {
  const apiKey = (process.env.EXPO_PUBLIC_GEMINI_API_KEY || "").trim();
  if (!apiKey || apiKey === "your_gemini_api_key_here") {
    throw new Error(
      "Chưa cấu hình Gemini API key. Hãy thêm EXPO_PUBLIC_GEMINI_API_KEY vào file .env rồi khởi động lại Expo."
    );
  }

  const weaknessContext = Array.isArray(mistakesContext)
    ? mistakesContext
        .map((item) => {
          if (typeof item === "string") return item;
          if (!item || typeof item !== "object") return "";
          const label = `${item.type || "vocabulary"} (${item.count || 0} lần)`;
          const example = item.original
            ? `; ví dụ "${item.original}" -> "${item.correction || ""}"`
            : "";
          return `${label}${example}`;
        })
        .filter(Boolean)
        .join("\n")
    : "";

  const modeInstruction =
    questionMode === "mixed" || questionMode === "weakness_review"
      ? "Trộn cả ba dạng: multiple_choice, fill_in_blank, translation_en_vi."
      : `Tất cả câu hỏi phải thuộc dạng "${questionMode}".`;
  const priorityInstruction =
    questionMode === "weakness_review"
      ? `Ưu tiên ôn các nhóm lỗi sau: ${weaknessContext || "điểm yếu đã ghi nhận"}.`
      : weaknessContext
        ? `Tập trung củng cố thêm các lỗi sau:\n${weaknessContext}`
        : "";

  const prompt = `
Bạn là chuyên gia khảo thí LinguLearn. Tạo chính xác ${numQuestions} câu hỏi tiếng ${targetLanguage}.
Trình độ CEFR: ${cefrLevel}. ${getQuizCefrGuidance(cefrLevel)}
Chủ đề: ${topic}.
${modeInstruction}
${priorityInstruction}
Quy tắc JSON gọn:
- multiple_choice: prompt tiếng Anh ngắn gọn, đúng 4 options, correctAnswer trùng khít một option.
- fill_in_blank: prompt bắt buộc chứa đúng chuỗi ___ tại chỗ trống, options là [].
- translation_en_vi: câu tiếng Anh hoàn chỉnh để dịch sang tiếng Việt, correctAnswer là bản dịch tham khảo ngắn, options là [].
- Mỗi câu có: id, type, prompt, hint (ngắn), options, correctAnswer, acceptedAnswers ([] cho trắc nghiệm/dịch), mistakeType (subject_verb_agreement|verb_tense|article_preposition|word_form_order|vocabulary|other), explanation (tiếng Việt, 1 câu ngắn gọn).
${validationFeedback ? `Lưu ý sửa từ lần trước: ${validationFeedback}` : ""}
Trả về DUY NHẤT JSON thuần (không markdown, không giải thích ngoài JSON) theo mẫu:
{"questions":[{"id":"q1","type":"multiple_choice","prompt":"...","hint":"","options":["A","B","C","D"],"correctAnswer":"A","acceptedAnswers":[],"mistakeType":"vocabulary","explanation":"..."}]}
`.trim();

  const maxOutputTokens =
    cefrLevel === "B2" || cefrLevel === "C1"
      ? Math.max(4096, numQuestions * 650)
      : Math.max(2560, numQuestions * 450);

  const maxNetRetries = 2;
  let lastError = null;

  for (let attempt = 0; attempt <= maxNetRetries; attempt += 1) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000);
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          signal: controller.signal,
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: prompt }] },
            contents: [
              {
                role: "user",
                parts: [{ text: `Tạo đề ${numQuestions} câu CEFR ${cefrLevel}.` }],
              },
            ],
            generationConfig: {
              responseMimeType: "application/json",
              temperature: 0.35,
              maxOutputTokens,
            },
          }),
        }
      );

      if (!response.ok) {
        const errorText = await response.text();
        let msg = "";
        try {
          msg = JSON.parse(errorText)?.error?.message || "";
        } catch {
          msg = "";
        }
        const retryable =
          response.status === 429 ||
          response.status === 503 ||
          response.status >= 500 ||
          /high demand|overloaded|unavailable|rate limit|resource_exhausted/i.test(msg);
        const httpErr = new Error(
          response.status === 429
            ? "Gemini đang chạm giới hạn tốc độ. Vui lòng thử lại sau."
            : response.status === 503 || /high demand|overloaded/i.test(msg)
              ? "Gemini đang quá tải (high demand). Vui lòng thử lại sau."
              : `Gemini không thể xử lý yêu cầu (HTTP ${response.status}).`
        );
        if (attempt < maxNetRetries && retryable) {
          lastError = httpErr;
          await sleep(1000 * Math.pow(2, attempt));
          continue;
        }
        throw httpErr;
      }

      const data = await response.json();
      const parts = data.candidates?.[0]?.content?.parts || [];
      const textParts = parts.filter(
        (part) => typeof part.text === "string" && !part.thought
      );
      const rawText = (textParts.length ? textParts : parts)
        .filter((part) => typeof part.text === "string")
        .map((part) => part.text)
        .join("")
        .trim();
      if (!rawText) {
        const emptyErr = new Error("Gemini không trả về nội dung. Vui lòng thử lại.");
        emptyErr.code = "INVALID_QUIZ_JSON";
        throw emptyErr;
      }

      const questions = safeParseQuizJson(rawText);
      if (questions.length < numQuestions) {
        const countErr = new Error(
          `AI không tạo đủ ${numQuestions} câu hỏi. Vui lòng thử tạo đề lại.`
        );
        countErr.code = "INVALID_QUIZ_JSON";
        throw countErr;
      }
      return questions.slice(0, numQuestions);
    } catch (error) {
      if (error.name === "AbortError") {
        const timeoutErr = new Error(
          "AI mất quá nhiều thời gian phản hồi. Vui lòng thử lại."
        );
        if (attempt < maxNetRetries) {
          lastError = timeoutErr;
          await sleep(1000 * Math.pow(2, attempt));
          continue;
        }
        throw timeoutErr;
      }
      if (
        error.message?.includes("Network request failed") ||
        error instanceof TypeError
      ) {
        throw new Error("Không có kết nối mạng. Kiểm tra internet rồi thử lại.");
      }
      throw error;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  throw lastError || new Error("Không thể tạo bộ câu hỏi lúc này.");
};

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
  const rawType = String(question.type || "multiple_choice")
    .trim()
    .toLowerCase();
  const type =
    rawType === "mcq" || rawType === "choice"
      ? "multiple_choice"
      : rawType === "fill_blank" || rawType === "fill"
        ? "fill_in_blank"
        : rawType === "translation"
          ? "translation_en_vi"
          : rawType;
  if (
    !["multiple_choice", "fill_in_blank", "translation_en_vi"].includes(type)
  ) {
    throw new Error(`Câu ${index + 1} có dạng không được hỗ trợ.`);
  }

  let prompt = String(question.prompt || question.question || "").trim();
  const options = Array.isArray(question.options)
    ? question.options
        .filter((option) => typeof option === "string" || typeof option === "number")
        .map((option) => String(option).trim())
        .filter(Boolean)
    : [];
  const oldCorrectIndex =
    Number.isInteger(question.correctIndex) && question.correctIndex >= 0
      ? question.correctIndex
      : question.correctAnswerIndex;
  let correctAnswer = String(
    question.correctAnswer ||
      (Number.isInteger(oldCorrectIndex) ? options[oldCorrectIndex] : "") ||
      ""
  ).trim();
  const acceptedAnswers = Array.isArray(question.acceptedAnswers)
    ? question.acceptedAnswers
        .filter((answer) => typeof answer === "string" && answer.trim())
        .map((answer) => answer.trim())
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
    const letterIdx = ["A", "B", "C", "D"].indexOf(correctAnswer.toUpperCase());
    if (letterIdx >= 0 && options[letterIdx]) {
      correctAnswer = options[letterIdx];
    }
    const correctOption = options.find(
      (option) => normalizeText(option) === normalizeText(correctAnswer)
    );
    if (!correctOption) {
      throw new Error(`Đáp án chuẩn câu ${index + 1} không nằm trong lựa chọn.`);
    }
    correctAnswer = correctOption;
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
  if (!Number.isInteger(numQuestions) || numQuestions < 1 || numQuestions > 10) {
    throw new Error("Số lượng câu hỏi phải từ 1 đến 10.");
  }

  try {
    const generationOptions = {
      targetLanguage,
      cefrLevel: level,
      topic,
      mistakesContext,
      numQuestions,
      questionMode,
    };

    const buildValidatedQuestions = async (opts) => {
      const questionsArray = await requestQuizQuestions(opts);
      const normalized = questionsArray.map(normalizeQuestion);
      if (
        !["mixed", "weakness_review"].includes(questionMode) &&
        normalized.some((question) => question.type !== questionMode)
      ) {
        throw new Error("Đề AI trả về không đúng dạng đã chọn. Vui lòng tạo lại.");
      }
      if (
        ["mixed", "weakness_review"].includes(questionMode) &&
        numQuestions >= 3 &&
        !["multiple_choice", "fill_in_blank", "translation_en_vi"].every(
          (type) => normalized.some((question) => question.type === type)
        )
      ) {
        throw new Error(
          "Đề hỗn hợp cần có đủ trắc nghiệm, điền từ và dịch nghĩa. Vui lòng tạo lại."
        );
      }
      return normalized;
    };

    let normalizedQuestions;
    try {
      normalizedQuestions = await buildValidatedQuestions(generationOptions);
    } catch (firstError) {
      const canRetryParse =
        firstError?.code === "INVALID_QUIZ_JSON" ||
        firstError?.code === "MISSING_FILL_IN_BLANK_MARKER" ||
        /định dạng|không đúng dạng|đủ trắc nghiệm|lựa chọn|chỗ trống|đáp án chuẩn/i.test(
          firstError?.message || ""
        );
      if (!canRetryParse) {
        throw firstError;
      }

      const retryFeedback =
        firstError.code === "MISSING_FILL_IN_BLANK_MARKER"
          ? "Mọi câu fill_in_blank bắt buộc chứa chuỗi ___ trong prompt."
          : "Hãy trả về DUY NHẤT JSON hợp lệ, ngắn gọn theo đúng schema, đủ số câu và đúng dạng yêu cầu.";
      normalizedQuestions = await buildValidatedQuestions({
        ...generationOptions,
        validationFeedback: retryFeedback,
      });
    }

    return normalizedQuestions.map((question, index) => ({
      ...question,
      id: `${question.id}-${index + 1}`,
      topic,
      level,
    }));
  } catch (error) {
    console.warn("Lỗi trong generateAdaptiveQuiz:", error?.message || error);
    return createFallbackQuestions(level, topic, numQuestions);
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
    console.warn("Lỗi khi lưu kết quả bài tập (saveQuizResult):", error);
    throw error;
  }
};
