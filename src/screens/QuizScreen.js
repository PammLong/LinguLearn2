import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StatusBar,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { auth } from "../services/firebaseConfig";
import { useAuthStore } from "../store/useAuthStore";
import { CEFR_LEVELS } from "../constants";
import {
  MISTAKE_TYPE_LABELS,
  resolveLearnerMistake,
  subscribeToLearnerMistakeProfile,
} from "../services/learnerProfileService";
import {
  generateAdaptiveQuiz,
  saveQuizResult,
} from "../services/quizService";
import { gradeTranslations } from "../services/llmService";
import { Ionicons } from "@expo/vector-icons";
import {
  AppButton,
  AppCard,
  AppHeader,
  IconBadge,
  SectionHeader,
  StatusBadge,
} from "../components/ui";
import { colors, spacing } from "../theme/tokens";

const QUESTION_TYPES = {
  multiple_choice: { label: "Trắc nghiệm", icon: "checkmark-circle-outline" },
  fill_in_blank: { label: "Điền từ", icon: "create-outline" },
  translation_en_vi: { label: "Dịch nghĩa", icon: "language-outline" },
};

const QUESTION_MODES = [
  { id: "mixed", label: "Hỗn hợp" },
  { id: "multiple_choice", label: "Trắc nghiệm" },
  { id: "fill_in_blank", label: "Điền từ" },
  { id: "translation_en_vi", label: "Dịch nghĩa" },
];

const normalizeAnswer = (value) =>
  String(value || "")
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/\s+/g, " ")
    .trim();

const isObjectiveAnswerCorrect = (question, answer) => {
  const acceptedAnswers = [
    question.correctAnswer,
    ...(Array.isArray(question.acceptedAnswers) ? question.acceptedAnswers : []),
  ];
  const normalizedAnswer = normalizeAnswer(answer);
  return acceptedAnswers.some(
    (acceptedAnswer) => normalizeAnswer(acceptedAnswer) === normalizedAnswer
  );
};

export const QuizScreen = () => {
  const navigation = useNavigation();
  const route = useRoute();
  const insets = useSafeAreaInsets();
  const submittingRef = useRef(false);
  const gradingRef = useRef(false);
  const startingRef = useRef(false);
  const advancedQuestionRef = useRef(-1);
  const quizStartedAtRef = useRef(null);

  const storeUser = useAuthStore((state) => state.user);
  const storeLevel = useAuthStore((state) => state.currentLevel);
  const currentUser = auth.currentUser || storeUser;
  const uid = currentUser?.uid || "guest_user";

  const topSafePadding =
    Math.max(
      insets.top,
      Platform.OS === "android" ? StatusBar.currentHeight || 28 : 20
    ) + 8;

  const initialMistakes = route.params?.mistakesContext || [];
  const initialTopic = route.params?.topic || "Ngữ pháp";
  const initialLevel = route.params?.level || storeLevel || "A1";
  const initialQuestionMode = route.params?.questionMode || "mixed";

  const [selectedLevel, setSelectedLevel] = useState(initialLevel);
  const [selectedTopic, setSelectedTopic] = useState(initialTopic);
  const [selectedQuestionCount, setSelectedQuestionCount] = useState(5);
  const [questionMode, setQuestionMode] = useState(initialQuestionMode);
  const [mistakesContext, setMistakesContext] = useState(initialMistakes);
  const [quizState, setQuizState] = useState(
    route.params?.autoStart ? "loading" : "setup"
  );
  const [questions, setQuestions] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [currentAnswer, setCurrentAnswer] = useState("");
  const [answers, setAnswers] = useState({});
  const [gradedAnswers, setGradedAnswers] = useState([]);
  const [currentGrade, setCurrentGrade] = useState(null);
  const [isFallbackQuiz, setIsFallbackQuiz] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [gradingCurrent, setGradingCurrent] = useState(false);
  const [gradingError, setGradingError] = useState("");
  const [setupError, setSetupError] = useState("");
  const [score, setScore] = useState(0);
  const [saveStatus, setSaveStatus] = useState("idle");
  const [mistakeProfile, setMistakeProfile] = useState({
    counts: {},
    examples: {},
  });

  const topics = [
    { id: "Ngữ pháp", label: "Ngữ pháp", icon: "reader-outline" },
    { id: "Từ vựng", label: "Từ vựng", icon: "book-outline" },
    { id: "Giao tiếp", label: "Giao tiếp", icon: "chatbubbles-outline" },
  ];

  useEffect(() => {
    if (route.params?.autoStart) {
      handleStartQuiz({
        topic: route.params.topic,
        level: route.params.level,
        numQuestions: route.params.numQuestions,
        questionMode: route.params.questionMode,
        mistakesContext: route.params.mistakesContext,
        weaknessType: route.params.weaknessType,
      });
    }
  }, [route.params?.autoStart, route.params?.retryAt]);

  useEffect(() => {
    if (!currentUser?.uid) {
      setMistakeProfile({ counts: {}, examples: {} });
      return undefined;
    }
    return subscribeToLearnerMistakeProfile(
      currentUser.uid,
      setMistakeProfile,
      (error) => console.warn("Không thể tải điểm yếu cho bài kiểm tra:", error)
    );
  }, [currentUser?.uid]);

  const frequentWeaknesses = Object.entries(mistakeProfile.counts || {})
    .filter(([, count]) => Number(count) > 0)
    .sort((first, second) => Number(second[1]) - Number(first[1]))
    .slice(0, 3);

  const handleStartQuiz = async (options = {}) => {
    if (startingRef.current) return;
    startingRef.current = true;
    const level = options.level || selectedLevel;
    const topic = options.topic || selectedTopic;
    const questionCount = options.numQuestions || selectedQuestionCount;
    const mode = options.questionMode || questionMode;
    const suppliedMistakes = Array.isArray(options.mistakesContext)
      ? options.mistakesContext
      : mistakesContext;
    if (options.level) setSelectedLevel(options.level);
    if (options.topic) setSelectedTopic(options.topic);
    if (options.numQuestions) setSelectedQuestionCount(options.numQuestions);
    if (options.questionMode) setQuestionMode(options.questionMode);
    if (Array.isArray(options.mistakesContext)) {
      setMistakesContext(options.mistakesContext);
    }
    setQuizState("loading");
    setSetupError("");
    setIsFallbackQuiz(false);
    try {
      let focusedMistakes = suppliedMistakes;
      if (
        mode === "weakness_review" &&
        !options.weaknessType &&
        !route.params?.weaknessType
      ) {
        focusedMistakes = frequentWeaknesses.map(([type, count]) => {
              const example = mistakeProfile.examples?.[type]?.[0] || {};
              return {
                ...example,
                type,
                count,
              };
        });
      }
      const generatedQuestions = await generateAdaptiveQuiz(
        "English",
        level,
        topic,
        focusedMistakes,
        questionCount,
        mode
      );
      if (!Array.isArray(generatedQuestions) || generatedQuestions.length === 0) {
        throw new Error("Không có câu hỏi nào được tạo. Vui lòng thử lại.");
      }

      setQuestions(generatedQuestions);
      setIsFallbackQuiz(generatedQuestions.some((question) => question.isFallback));
      quizStartedAtRef.current = Date.now();
      setCurrentIndex(0);
      setCurrentAnswer("");
      setAnswers({});
      setGradedAnswers([]);
      setCurrentGrade(null);
      setShowHint(false);
      setGradingError("");
      setSetupError("");
      setScore(0);
      setSaveStatus("idle");
      submittingRef.current = false;
      gradingRef.current = false;
      setQuizState("in_progress");
    } catch (error) {
      console.warn("Lỗi khi tạo quiz:", error?.message || error);
      setSetupError(
        error.message || "Vui lòng kiểm tra kết nối mạng và thử lại."
      );
      setQuizState("setup");
    } finally {
      startingRef.current = false;
    }
  };

  const completeQuiz = async (finalAnswers, results) => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    const finalScore = results.reduce((total, result) => total + result.score, 0);
    const detailedAnswers = Object.fromEntries(
      results.map((result, index) => [index, result])
    );

    setAnswers(finalAnswers);
    setGradedAnswers(results);
    setScore(finalScore);
    setQuizState("completed");
    setSaveStatus("saving");

    try {
      await saveQuizResult(uid, {
        type: "adaptive_quiz",
        targetLanguage: "English",
        level: selectedLevel,
        cefrLevel: storeLevel,
        displayName: currentUser?.displayName,
        topic: selectedTopic,
        score: finalScore,
        totalQuestions: questions.length,
        durationMs: quizStartedAtRef.current
          ? Date.now() - quizStartedAtRef.current
          : undefined,
        questions: questions.map((question) => ({
          id: question.id,
          type: question.type,
          prompt: question.prompt,
          hint: question.hint || "",
          options: question.options || [],
          correctAnswer: question.correctAnswer,
          acceptedAnswers: question.acceptedAnswers || [],
          explanation: question.explanation || "",
        })),
        answers: detailedAnswers,
        evaluations: results,
      });
      setSaveStatus("saved");
    } catch (error) {
      console.warn("Lưu tiến độ bài tập thất bại:", error);
      setSaveStatus("error");
    } finally {
      submittingRef.current = false;
    }
  };

  const gradeCurrentAnswer = async (answerText = currentAnswer) => {
    const answer = String(answerText || "").trim();
    if (!answer) {
      Alert.alert("Chưa có câu trả lời", "Hãy nhập hoặc chọn đáp án trước khi tiếp tục.");
      return;
    }
    if (gradingRef.current || currentGrade) return;

    gradingRef.current = true;
    setGradingCurrent(true);
    setGradingError("");
    const question = questions[currentIndex];
    try {
      const localMatch = isObjectiveAnswerCorrect(question, answer);
      const needsAiGrading =
        (question.type === "translation_en_vi" || question.type === "essay") &&
        !localMatch;

      let aiGrade = null;
      if (needsAiGrading) {
        aiGrade = await gradeTranslations(
          {
            id: String(currentIndex),
            prompt: question.prompt,
            answer,
            referenceAnswer: question.correctAnswer,
          },
          selectedLevel
        );
      }

      const isCorrect = aiGrade ? aiGrade.isCorrect : localMatch;
      const result = {
        id: question.id,
        questionId: question.id,
        type: question.type,
        prompt: question.prompt,
        hint: question.hint || "",
        userAnswer: answer,
        isCorrect,
        score: aiGrade ? aiGrade.score : isCorrect ? 1 : 0,
        correctAnswer: question.correctAnswer,
        acceptedAnswers: question.acceptedAnswers || [],
        mistakeType: question.mistakeType || "other",
        referenceAnswer:
          aiGrade?.referenceAnswer ||
          (question.type === "translation_en_vi" ? question.correctAnswer || "" : ""),
        feedback: aiGrade?.feedback || question.explanation,
        explanation: question.explanation || "",
      };
      const finalAnswers = { ...answers, [currentIndex]: answer };
      const finalResults = questions.map(
        (_, index) =>
          (index === currentIndex ? result : gradedAnswers[index]) || null
      );
      setCurrentAnswer(answer);
      setAnswers(finalAnswers);
      setCurrentGrade(result);
      setGradedAnswers(finalResults);
      if (result.isCorrect && questionMode === "weakness_review") {
        resolveLearnerMistake(
          uid,
          question.mistakeType,
          `review-${quizStartedAtRef.current}-${question.id}`
        ).catch((error) =>
          console.warn("Không thể cập nhật tiến độ ôn tập:", error?.message || error)
        );
      }

      if (currentIndex === questions.length - 1) {
        await completeQuiz(
          finalAnswers,
          finalResults.filter(Boolean)
        );
      }
    } catch (error) {
      console.warn("Không thể chấm câu trả lời:", error?.message || error);
      setGradingError(
        error?.message ||
          "AI đang bận hoặc phản hồi chậm. Bạn có thể thử lại hoặc tiếp tục câu sau."
      );
    } finally {
      gradingRef.current = false;
      setGradingCurrent(false);
    }
  };

  const handleContinueAfterGradingError = async () => {
    if (gradingRef.current || submittingRef.current) return;
    gradingRef.current = true;
    setGradingCurrent(true);
    try {
      const question = questions[currentIndex];
      const answer = String(currentAnswer || "").trim();
      const fallbackResult = {
        id: question.id,
        questionId: question.id,
        type: question.type,
        prompt: question.prompt,
        hint: question.hint || "",
        userAnswer: answer,
        isCorrect: false,
        score: 0,
        correctAnswer: question.correctAnswer,
        acceptedAnswers: question.acceptedAnswers || [],
        mistakeType: question.mistakeType || "other",
        referenceAnswer: question.correctAnswer || "",
        feedback: "Chưa thể chấm câu này do AI đang bận.",
        explanation: question.explanation || "",
      };
      const finalAnswers = { ...answers, [currentIndex]: answer };
      const finalResults = questions.map(
        (_, index) =>
          (index === currentIndex ? fallbackResult : gradedAnswers[index]) ||
          null
      );
      setAnswers(finalAnswers);
      setGradedAnswers(finalResults);
      setGradingError("");

      if (currentIndex >= questions.length - 1) {
        await completeQuiz(finalAnswers, finalResults.filter(Boolean));
        return;
      }

      setCurrentIndex((index) => index + 1);
      setCurrentAnswer("");
      setCurrentGrade(null);
      setShowHint(false);
    } finally {
      gradingRef.current = false;
      setGradingCurrent(false);
    }
  };

  const handleNextQuestion = () => {
    if (
      !currentGrade ||
      gradingRef.current ||
      submittingRef.current ||
      currentIndex >= questions.length - 1 ||
      advancedQuestionRef.current === currentIndex
    ) {
      return;
    }
    advancedQuestionRef.current = currentIndex;
    setCurrentIndex((index) => index + 1);
    setCurrentAnswer("");
    setCurrentGrade(null);
    setShowHint(false);
    setGradingError("");
  };

  const resetQuiz = () => {
    setQuestions([]);
    setCurrentIndex(0);
    setCurrentAnswer("");
    setAnswers({});
    setGradedAnswers([]);
    setCurrentGrade(null);
    setShowHint(false);
    setGradingError("");
    setSetupError("");
    setScore(0);
    setSaveStatus("idle");
    quizStartedAtRef.current = null;
    submittingRef.current = false;
    gradingRef.current = false;
    startingRef.current = false;
    advancedQuestionRef.current = -1;
    setIsFallbackQuiz(false);
    setQuizState("setup");
  };

  if (quizState === "setup") {
    return (
      <View style={{ paddingTop: topSafePadding }} className="flex-1 bg-slate-50">
        <ScrollView className="flex-1 p-5" showsVerticalScrollIndicator={false}>
          <AppHeader
            title="Kiểm tra thích ứng"
            subtitle="Luyện tập và nhận phản hồi từ AI"
            onBack={() => navigation.goBack()}
            style={{ marginHorizontal: -20, marginTop: -20, marginBottom: 20 }}
          />

          {mistakesContext.length > 0 && (
            <View className="bg-amber-50 border border-amber-300 rounded-2xl p-4 mb-6">
              <View className="mb-1 flex-row items-center">
                <Ionicons name="locate-outline" size={16} color={colors.warning} />
                <Text className="ml-1 text-xs font-bold uppercase text-amber-800">
                  Ôn luyện trọng tâm
                </Text>
              </View>
              <Text className="text-xs text-slate-600 leading-relaxed">
                AI sẽ ưu tiên các lỗi sai từ phiên trò chuyện gần nhất.
              </Text>
            </View>
          )}

          <Text className="text-sm font-bold text-slate-700 uppercase mb-3">
            1. Chọn cấp độ
          </Text>
          <View className="mb-5">
            {CEFR_LEVELS.map((level) => {
              const selected = selectedLevel === level.id;
              return (
                <TouchableOpacity
                  key={level.id}
                  activeOpacity={0.8}
                  onPress={() => setSelectedLevel(level.id)}
                  disabled={quizState === "loading"}
                  className={`p-4 rounded-2xl border flex-row items-center justify-between mb-2 ${
                    selected
                      ? "bg-blue-50 border-blue-500"
                      : "bg-white border-slate-200"
                  }`}
                >
                  <View>
                    <Text
                      className={`text-base font-bold ${
                        selected ? "text-blue-700" : "text-slate-800"
                      }`}
                    >
                      {level.label}
                    </Text>
                    <Text className="text-xs text-slate-400 mt-0.5">
                      {level.description}
                    </Text>
                  </View>
                  {selected && (
                    <Text className="text-blue-600 font-bold">✓</Text>
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
          {!frequentWeaknesses.length ? (
            <View className="mb-5 flex-row rounded-2xl border border-slate-200 bg-white p-4">
              <IconBadge icon="leaf-outline" tone="success" size={36} iconSize={19} style={{ marginRight: 12 }} />
              <View className="flex-1">
                <Text className="text-sm font-bold text-slate-700">
                  Hồ sơ điểm yếu đang trống
                </Text>
                <Text className="mt-1 text-xs leading-5 text-slate-500">
                  Hoàn thành vài bài kiểm tra hoặc buổi Gia sư AI để mở chế độ ôn tập cá nhân hóa.
                </Text>
              </View>
            </View>
          ) : null}
          {setupError ? (
            <View className="mb-5 flex-row items-center rounded-2xl border border-red-100 bg-red-50 p-4">
              <IconBadge icon="cloud-offline-outline" tone="danger" size={36} iconSize={19} style={{ marginRight: 12 }} />
              <View className="flex-1">
                <Text className="text-sm font-bold text-red-800">
                  Chưa tạo được đề
                </Text>
                <Text className="mt-1 text-xs leading-5 text-red-700">
                  {setupError}
                </Text>
                <TouchableOpacity
                  onPress={handleStartQuiz}
                  className="mt-2 self-start rounded-lg bg-red-100 px-3 py-2"
                >
                  <Text className="text-xs font-bold text-red-800">
                    Thử lại
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : null}

          <Text className="text-sm font-bold text-slate-700 uppercase mb-3">
            2. Chọn chủ đề
          </Text>
          <View className="flex-row mb-6">
            {topics.map((topic) => {
              const selected = selectedTopic === topic.id;
              return (
                <TouchableOpacity
                  key={topic.id}
                  activeOpacity={0.8}
                  onPress={() => setSelectedTopic(topic.id)}
                  className={`flex-1 p-3 rounded-2xl border items-center mx-1 ${
                    selected
                      ? "bg-blue-50 border-blue-500"
                      : "bg-white border-slate-200"
                  }`}
                >
                  <Ionicons name={topic.icon} size={22} color={selected ? colors.primary : colors.textSecondary} style={{ marginBottom: 4 }} />
                  <Text
                    className={`text-xs font-bold ${
                      selected ? "text-blue-700" : "text-slate-700"
                    }`}
                  >
                    {topic.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text className="text-sm font-bold text-slate-700 uppercase mb-3">
            3. Chọn dạng bài
          </Text>
          <View className="flex-row flex-wrap mb-8">
            {[
              ...QUESTION_MODES,
              ...(frequentWeaknesses.length
                ? [{ id: "weakness_review", label: "Ôn tập điểm yếu" }]
                : []),
            ].map((mode) => {
              const selected = questionMode === mode.id;
              return (
                <TouchableOpacity
                  key={mode.id}
                  activeOpacity={0.8}
                  onPress={() => setQuestionMode(mode.id)}
                  className={`px-4 py-3 rounded-full border mr-2 mb-2 ${
                    selected
                      ? "bg-blue-600 border-blue-600"
                      : "bg-white border-slate-200"
                  }`}
                >
                  <Text
                    className={`text-xs font-bold ${
                      selected ? "text-white" : "text-slate-700"
                    }`}
                  >
                    {mode.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          {questionMode === "weakness_review" ? (
            <View className="rounded-2xl border border-amber-200 bg-amber-50 p-4 mb-5">
              <Text className="text-xs font-bold uppercase text-amber-800 mb-2">
                Ưu tiên các nhóm lỗi thường gặp
              </Text>
              {frequentWeaknesses.map(([type, count]) => (
                <Text key={type} className="text-xs text-amber-900 leading-5">
                  • {MISTAKE_TYPE_LABELS[type] || type}: {count} lần
                </Text>
              ))}
            </View>
          ) : null}

          <Text className="text-sm font-bold text-slate-700 uppercase mb-3">
            4. Số lượng câu
          </Text>
          <View className="flex-row flex-wrap mb-8">
            {[3, 5, 8, 10].map((count) => {
              const selected = selectedQuestionCount === count;
              return (
                <TouchableOpacity
                  key={count}
                  onPress={() => setSelectedQuestionCount(count)}
                  className={`mr-2 rounded-full border px-4 py-2.5 ${
                    selected
                      ? "border-blue-600 bg-blue-600"
                      : "border-slate-200 bg-white"
                  }`}
                >
                  <Text
                    className={`text-xs font-bold ${
                      selected ? "text-white" : "text-slate-700"
                    }`}
                  >
                    {count} câu
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <AppButton
            title="Bắt đầu làm bài"
            icon="play"
            onPress={handleStartQuiz}
            loading={quizState === "loading"}
            style={{ marginBottom: spacing.xxl }}
          />
        </ScrollView>
      </View>
    );
  }

  if (quizState === "loading" || quizState === "grading") {
    const isGrading = quizState === "grading";
    return (
      <ScrollView
        style={{ paddingTop: topSafePadding }}
        className="flex-1 bg-slate-50"
        contentContainerStyle={{ padding: 24 }}
      >
        <View className="items-center py-6">
          <ActivityIndicator size="large" color={colors.primary} />
          <Text className="mt-4 text-xl font-bold text-slate-800 text-center">
            {isGrading ? "AI đang chấm bài..." : "AI đang tạo câu hỏi..."}
          </Text>
          <Text className="mt-1 text-xs text-slate-500 text-center leading-relaxed">
            {isGrading
              ? "Các câu dịch đang được đánh giá theo ngữ nghĩa."
              : `Đang chuẩn bị đề ${selectedLevel} về chủ đề "${selectedTopic}".`}
          </Text>
        </View>
        {[0, 1, 2].map((item) => (
          <View
            key={item}
            className="mb-4 rounded-3xl border border-slate-100 bg-white p-5"
          >
            <View className="mb-4 h-4 w-24 rounded-full bg-slate-200" />
            <View className="mb-2 h-5 w-full rounded-lg bg-slate-200" />
            <View className="mb-5 h-5 w-3/4 rounded-lg bg-slate-200" />
            <View className="h-11 w-full rounded-xl bg-slate-100" />
          </View>
        ))}
      </ScrollView>
    );
  }

  if (quizState === "completed") {
    const total = questions.length;
    const percentage =
      total > 0 ? Math.round((score / total) * 100) : 0;
    const correctCount = gradedAnswers.filter((result) => result.isCorrect).length;
    const isPassed = percentage >= 60;

    return (
      <View style={{ paddingTop: topSafePadding }} className="flex-1 bg-slate-50">
        <ScrollView
          className="flex-1 p-5"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 32 }}
        >
          <AppCard style={{ alignItems: "center", marginBottom: spacing.lg }}>
            <IconBadge
              icon={isPassed ? "trophy-outline" : "barbell-outline"}
              tone={isPassed ? "success" : "primary"}
              size={58}
              iconSize={29}
              style={{ marginBottom: 12 }}
            />
            <Text className="text-2xl font-bold text-slate-800 mb-1 text-center">
              {isPassed ? "Làm tốt lắm!" : "Cố gắng thêm nhé!"}
            </Text>
            <Text className="text-xs text-slate-400 mb-5 text-center">
              Kết quả kiểm tra cấp độ {selectedLevel}
            </Text>
            <View className="w-full items-center rounded-2xl border border-indigo-100 bg-indigo-50 p-5 mb-4">
              <Text className="text-4xl font-extrabold text-blue-600">
                {score.toFixed(1)} / {total}
              </Text>
              <Text className="text-xs font-semibold text-blue-800 mt-1">
                {correctCount} câu đúng · {percentage}% điểm tối đa
              </Text>
            </View>
            <View className="flex-row items-center">
              {saveStatus === "saving" && (
                <>
                  <ActivityIndicator size="small" color={colors.primary} />
                  <Text className="text-xs text-blue-600 ml-2">
                    Đang lưu kết quả...
                  </Text>
                </>
              )}
              {saveStatus === "saved" && (
                <Text className="text-xs text-emerald-600 font-semibold">
                  ✓ Đã lưu kết quả lên Firebase
                </Text>
              )}
              {saveStatus === "error" && (
                <Text className="text-xs text-amber-700 font-semibold text-center">
                  Không đồng bộ được kết quả lên Firebase. Hãy kiểm tra mạng và
                  quyền truy cập.
                </Text>
              )}
            </View>
          </AppCard>

          <SectionHeader title="Chi tiết từng câu" />
          {gradedAnswers.map((result, index) => {
            const typeInfo = QUESTION_TYPES[result.type];
            const partial = !result.isCorrect && result.score > 0;
            return (
              <View
                key={`${result.questionId}-${index}`}
                className="bg-white rounded-2xl border border-slate-100 p-4 mb-3"
              >
                <View className="flex-row items-center justify-between mb-3">
                  <Text className="text-xs font-bold text-slate-500">
                    CÂU {index + 1}
                  </Text>
                  <StatusBadge
                    label={
                      result.isCorrect
                        ? "Đúng"
                        : partial
                          ? `Một phần (${Math.round(result.score * 100)}%)`
                          : "Chưa đúng"
                    }
                    tone={result.isCorrect ? "success" : partial ? "warning" : "danger"}
                    icon={result.isCorrect ? "checkmark-circle" : "alert-circle-outline"}
                  />
                </View>
                <View className="mb-2 flex-row items-center">
                  <Ionicons name={typeInfo?.icon || "help-circle-outline"} size={15} color={colors.primary} />
                  <Text className="ml-1 text-xs font-semibold text-blue-700">{typeInfo?.label}</Text>
                </View>
                <Text className="text-sm font-semibold text-slate-800 leading-relaxed mb-3">
                  {result.prompt}
                </Text>
                <Text className="text-xs text-slate-500 mb-1">
                  Câu trả lời của bạn
                </Text>
                <Text className="text-sm text-slate-800 mb-3">
                  {result.userAnswer}
                </Text>
                <Text className="text-xs text-slate-500 mb-1">
                  {result.type === "translation_en_vi"
                    ? "Bản dịch tham khảo"
                    : "Đáp án chuẩn"}
                </Text>
                <Text className="text-sm text-emerald-800 font-medium mb-3">
                  {result.referenceAnswer || result.correctAnswer}
                  {result.type === "fill_in_blank" &&
                    result.acceptedAnswers.length > 0 &&
                    ` (chấp nhận: ${result.acceptedAnswers.join(", ")})`}
                </Text>
                {result.feedback ? (
                  <>
                    <Text className="text-xs text-slate-500 mb-1">
                      {result.type === "translation_en_vi"
                        ? "Nhận xét từ AI"
                        : "Giải thích"}
                    </Text>
                    <Text className="text-xs text-slate-700 leading-relaxed">
                      {result.feedback}
                    </Text>
                  </>
                ) : null}
              </View>
            );
          })}

          <AppButton
            title="Làm bộ câu hỏi khác"
            icon="refresh-outline"
            onPress={resetQuiz}
            style={{ marginTop: spacing.sm, marginBottom: spacing.md }}
          />
          <AppButton
            title="Quay về trang chủ"
            icon="home-outline"
            variant="secondary"
            onPress={() => navigation.navigate("Home")}
          />
        </ScrollView>
      </View>
    );
  }

  const currentQuestion = questions[currentIndex] || {};
  const typeInfo = QUESTION_TYPES[currentQuestion.type];
  const progressPercent =
    questions.length > 0
      ? Math.round(((currentIndex + 1) / questions.length) * 100)
      : 0;
  const isTranslation = currentQuestion.type === "translation_en_vi";

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, paddingTop: topSafePadding }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={Platform.OS === "ios" ? insets.top : 0}
      className="bg-slate-50"
    >
      <ScrollView
        className="flex-1 p-5"
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: 32 }}
      >
        <View className="flex-row justify-between items-center mb-3">
          <TouchableOpacity
            onPress={() =>
              Alert.alert("Dừng bài kiểm tra?", "Câu trả lời hiện tại sẽ bị hủy.", [
                { text: "Tiếp tục làm", style: "cancel" },
                { text: "Thoát", style: "destructive", onPress: resetQuiz },
              ])
            }
          >
            <View className="flex-row items-center">
              <Ionicons name="close-circle-outline" size={18} color={colors.textMuted} />
              <Text className="ml-1 text-sm font-bold text-slate-500">Thoát</Text>
            </View>
          </TouchableOpacity>
          <View className="bg-blue-50 px-3 py-1 rounded-full border border-blue-100">
            <Text className="text-blue-700 font-bold text-xs">
              CÂU {currentIndex + 1} / {questions.length}
            </Text>
          </View>
          <Text className="text-xs font-semibold text-slate-500">
            Đã trả lời {Object.keys(answers).length}
          </Text>
        </View>

        <View className="w-full bg-slate-200 h-2 rounded-full overflow-hidden mb-5">
          <View
            className="bg-blue-600 h-full rounded-full"
            style={{ width: `${progressPercent}%` }}
          />
        </View>

        {isFallbackQuiz ? (
          <View className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2">
            <Text className="text-xs leading-5 text-amber-800">
              AI đang tạm thời không khả dụng. Đang dùng câu hỏi trắc nghiệm dự phòng cấp độ {selectedLevel}.
            </Text>
          </View>
        ) : null}

        <AppCard style={{ marginBottom: spacing.lg }}>
          <StatusBadge
            label={typeInfo?.label || "Câu hỏi"}
            icon={typeInfo?.icon || "help-circle-outline"}
            tone="primary"
            style={{ marginBottom: 14 }}
          />
          <Text className="text-lg font-bold text-slate-800 leading-snug">
            {currentQuestion.prompt}
          </Text>
          {currentQuestion.hint ? (
            <View className="mt-3">
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => setShowHint((prev) => !prev)}
                className="self-start flex-row items-center rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1"
              >
                <Ionicons
                  name={showHint ? "eye-off-outline" : "bulb-outline"}
                  size={13}
                  color={colors.primary}
                />
                <Text className="ml-1 text-xs font-semibold text-blue-600">
                  {showHint ? "Ẩn gợi ý" : "Xem gợi ý"}
                </Text>
              </TouchableOpacity>
              {showHint ? (
                <Text className="text-xs text-slate-500 mt-2">
                  Gợi ý: {currentQuestion.hint}
                </Text>
              ) : null}
            </View>
          ) : null}
        </AppCard>

        {currentQuestion.type === "multiple_choice" ? (
          <View className="mb-4">
            {currentQuestion.options?.map((option, index) => {
              const selected = currentAnswer === option;
              const isCorrectOption =
                currentGrade &&
                normalizeAnswer(option) ===
                  normalizeAnswer(currentQuestion.correctAnswer);
              const isWrongSelection =
                currentGrade && selected && !currentGrade.isCorrect;
              return (
                <TouchableOpacity
                  key={`${index}-${option}`}
                  activeOpacity={0.8}
                  disabled={Boolean(currentGrade) || gradingCurrent || saveStatus === "saving"}
                  onPress={() => gradeCurrentAnswer(option)}
                  className={`p-4 rounded-2xl border-2 flex-row items-center mb-3 ${
                    isCorrectOption
                      ? "bg-emerald-50 border-emerald-500"
                      : isWrongSelection
                        ? "bg-red-50 border-red-500"
                        : selected
                      ? "bg-blue-50 border-blue-500"
                      : "bg-white border-slate-200"
                  }`}
                >
                  <View
                    className={`w-8 h-8 rounded-full items-center justify-center mr-3 ${
                      isCorrectOption
                        ? "bg-emerald-600"
                        : isWrongSelection
                          ? "bg-red-500"
                          : selected
                            ? "bg-blue-600"
                            : "bg-slate-100"
                    }`}
                  >
                    <Text
                      className={`font-bold text-xs ${
                        isCorrectOption || isWrongSelection || selected
                          ? "text-white"
                          : "text-slate-600"
                      }`}
                    >
                      {String.fromCharCode(65 + index)}
                    </Text>
                  </View>
                  <Text
                    className={`flex-1 text-base ${
                      isCorrectOption
                        ? "text-emerald-800 font-bold"
                        : isWrongSelection
                          ? "text-red-700 font-bold"
                          : selected
                        ? "text-blue-700 font-bold"
                        : "text-slate-700"
                    }`}
                  >
                    {option}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        ) : (
          <View className="mb-5">
            <TextInput
              value={currentAnswer}
              onChangeText={setCurrentAnswer}
              editable={!currentGrade && !gradingCurrent && saveStatus !== "saving"}
              placeholder={
                isTranslation
                  ? "Nhập bản dịch tiếng Việt của bạn..."
                  : "Nhập từ hoặc cụm từ còn thiếu..."
              }
              placeholderTextColor="#94a3b8"
              multiline={isTranslation}
              numberOfLines={isTranslation ? 4 : 1}
              textAlignVertical={isTranslation ? "top" : "center"}
              autoCapitalize={isTranslation ? "sentences" : "none"}
              className={`w-full bg-white border border-slate-200 rounded-2xl px-4 py-4 text-slate-800 ${
                isTranslation ? "min-h-28" : "min-h-14"
              }`}
              accessibilityLabel={
                isTranslation ? "Câu dịch tiếng Việt" : "Đáp án điền từ"
              }
            />
          </View>
        )}

        {gradingError ? (
          <View className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 p-3.5">
            <Text className="text-xs leading-5 text-amber-900">
              {gradingError}
            </Text>
            <View className="mt-3 flex-row gap-2">
              <TouchableOpacity
                activeOpacity={0.8}
                disabled={gradingCurrent || saveStatus === "saving"}
                onPress={() => gradeCurrentAnswer()}
                className="flex-1 rounded-xl border border-amber-300 bg-white py-2.5 items-center justify-center"
              >
                <Text className="text-xs font-bold text-amber-900">
                  Thử chấm lại
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                activeOpacity={0.8}
                disabled={gradingCurrent || saveStatus === "saving"}
                onPress={handleContinueAfterGradingError}
                className="flex-1 rounded-xl bg-amber-600 py-2.5 items-center justify-center"
              >
                <Text className="text-xs font-bold text-white">
                  {currentIndex === questions.length - 1
                    ? "Hoàn thành bài"
                    : "Tiếp tục câu sau"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}
        {gradingCurrent ? (
          <View className="mb-4 flex-row items-center justify-center rounded-xl bg-blue-50 py-3">
            <ActivityIndicator size="small" color={colors.primary} />
            <Text className="ml-2 text-xs font-medium text-blue-700">
              {isTranslation ? "AI đang chấm câu dịch..." : "Đang kiểm tra câu trả lời..."}
            </Text>
          </View>
        ) : null}
        {currentGrade ? (
          <View
            className={`mb-4 rounded-2xl border p-4 ${
              currentGrade.isCorrect
                ? "border-emerald-200 bg-emerald-50"
                : currentGrade.score > 0
                  ? "border-amber-200 bg-amber-50"
                  : "border-red-200 bg-red-50"
            }`}
          >
            <Text
              className={`text-sm font-bold ${
                currentGrade.isCorrect
                  ? "text-emerald-800"
                  : "text-amber-800"
              }`}
            >
              {currentGrade.isCorrect
                ? "✓ Chính xác!"
                : currentGrade.score > 0
                  ? `Gần đúng · ${Math.round(currentGrade.score * 100)}%`
                  : "Chưa chính xác"}
            </Text>
            <Text className="mt-2 text-xs text-slate-600">
              {isTranslation ? "Bản dịch tham khảo:" : "Đáp án:"}
            </Text>
            <Text className="mt-1 text-sm font-semibold text-slate-800">
              {currentGrade.referenceAnswer || currentGrade.correctAnswer}
              {currentQuestion.type === "fill_in_blank" &&
              currentGrade.acceptedAnswers.length
                ? ` (cũng chấp nhận: ${currentGrade.acceptedAnswers.join(", ")})`
                : ""}
            </Text>
            {currentGrade.feedback ? (
              <Text className="mt-2 text-xs leading-5 text-slate-700">
                {currentGrade.feedback}
              </Text>
            ) : null}
          </View>
        ) : null}

        {currentGrade ? (
          <AppButton
            title={
              currentIndex === questions.length - 1
                ? "Xem tổng kết & lời giải"
                : "Câu tiếp theo"
            }
            icon={currentIndex === questions.length - 1 ? "checkmark-done" : "arrow-forward"}
            onPress={handleNextQuestion}
            disabled={gradingCurrent || saveStatus === "saving"}
          />
        ) : currentQuestion.type !== "multiple_choice" ? (
          <AppButton
            title={isTranslation ? "Chấm câu này bằng AI" : "Kiểm tra đáp án"}
            icon={isTranslation ? "sparkles-outline" : "checkmark"}
            onPress={() => gradeCurrentAnswer()}
            disabled={!currentAnswer.trim() || gradingCurrent || saveStatus === "saving"}
            loading={gradingCurrent}
          />
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

export default QuizScreen;
