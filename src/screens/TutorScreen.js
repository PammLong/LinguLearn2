import React, { useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import * as Speech from "expo-speech";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { auth } from "../services/firebaseConfig";
import { getFirebaseSyncErrorMessage } from "../services/firebaseError";
import { useAuthStore } from "../store/useAuthStore";
import { subscribeToLearnerMistakeProfile } from "../services/learnerProfileService";
import {
  evaluateTutorSession,
  suggestTutorReplies,
  tutorReply,
} from "../services/llmService";
import { evaluateSpeakingPractice } from "../services/aiService";
import {
  completeTutorSession,
  createTutorSession,
  saveTutorSessionAnalysis,
  saveTutorSessionMessage,
} from "../services/tutorService";
import { Ionicons } from "@expo/vector-icons";
import {
  AppButton,
  AppCard,
  AppHeader,
  IconBadge,
  StatusBadge,
} from "../components/ui";
import { colors, spacing } from "../theme/tokens";

const TOPIC_SUGGESTIONS = [
  "Travel",
  "Food and cooking",
  "Job interview",
  "Daily routine",
  "Movies and music",
];

const formatTutorError = (error) => {
  if (error.message?.includes("Network request failed")) {
    return "Không có kết nối mạng. Kiểm tra internet rồi thử lại.";
  }
  return error.message || "Đã có lỗi xảy ra. Vui lòng thử lại.";
};

export const TutorScreen = () => {
  const insets = useSafeAreaInsets();
  const listRef = useRef(null);
  const activeSessionIdRef = useRef(null);
  const startInFlightRef = useRef(false);
  const sendInFlightRef = useRef(false);
  const endingRef = useRef(false);
  const suggestionRequestRef = useRef(0);
  const storeUser = useAuthStore((state) => state.user);
  const cefrLevel = useAuthStore((state) => state.currentLevel);
  const uid = auth.currentUser?.uid || storeUser?.uid;
  const [phase, setPhase] = useState("setup");
  const [topic, setTopic] = useState("");
  const [session, setSession] = useState(null);
  const [messages, setMessages] = useState([]);
  const [analysis, setAnalysis] = useState(null);
  const [inputText, setInputText] = useState("");
  const [loading, setLoading] = useState(false);
  const [ending, setEnding] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [historyError, setHistoryError] = useState("");
  const [replySuggestions, setReplySuggestions] = useState([]);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [suggestionsError, setSuggestionsError] = useState("");
  const [speakingPractice, setSpeakingPractice] = useState(false);
  const [retryContext, setRetryContext] = useState(null);
  const [mistakeProfile, setMistakeProfile] = useState({
    counts: {},
    examples: {},
  });

  React.useEffect(() => {
    if (!uid) {
      setMistakeProfile({ counts: {}, examples: {} });
      return undefined;
    }
    return subscribeToLearnerMistakeProfile(
      uid,
      setMistakeProfile,
      (error) => console.error("Không thể tải điểm yếu cho Gia sư AI:", error)
    );
  }, [uid]);

  const handleInactiveSession = (sessionId) => {
    if (activeSessionIdRef.current !== sessionId) return;
    activeSessionIdRef.current = null;
    endingRef.current = false;
    setEnding(false);
    setPhase("setup");
    setSession(null);
    setMessages([]);
    setAnalysis(null);
    setInputText("");
    setRetryContext(null);
    suggestionRequestRef.current += 1;
    setReplySuggestions([]);
    setSuggestionsLoading(false);
    setSuggestionsError("");
    setErrorMessage("Phiên luyện tập đã kết thúc. Hãy bắt đầu một phiên mới.");
    setHistoryError("");
  };

  const getTutorResponse = async (text, history, activeSession, practice) => {
    if (!practice) {
      const reply = await tutorReply(
        activeSession.topic,
        history.map(({ role, text: messageText }) => ({
          role,
          text: messageText,
        })),
        text,
        activeSession.cefrLevel || cefrLevel,
        mistakeProfile
      );
      return { text: reply, speechText: reply };
    }

    const feedback = await evaluateSpeakingPractice(
      text,
      activeSession.cefrLevel || cefrLevel
    );
    return {
      text: [
        `Độ tự nhiên: ${feedback.naturalnessScore}/10`,
        feedback.correctedSentence
          ? `Câu gợi ý: ${feedback.correctedSentence}`
          : "",
        feedback.feedback,
        feedback.pronunciationTip
          ? `Gợi ý phát âm: ${feedback.pronunciationTip}`
          : "",
      ]
        .filter(Boolean)
        .join("\n"),
      speechText: feedback.correctedSentence || text,
    };
  };

  const handleStart = async () => {
    const selectedTopic = topic.trim();
    if (startInFlightRef.current || phase !== "setup") return;
    if (!selectedTopic) {
      setErrorMessage("Hãy nhập hoặc chọn một chủ đề để bắt đầu.");
      return;
    }
    if (!uid) {
      setErrorMessage("Đăng nhập để lưu phiên luyện tập Gia sư AI.");
      return;
    }

    startInFlightRef.current = true;
    setLoading(true);
    setErrorMessage("");
    setRetryContext(null);
    setHistoryError("");
    try {
      const opening = `That sounds like a great topic! Let's talk about ${selectedTopic}. What interests you most about it?`;
      const { session: newSession, persistence } = createTutorSession(
        uid,
        selectedTopic,
        opening,
        cefrLevel
      );
      await persistence;
      activeSessionIdRef.current = newSession.id;
      endingRef.current = false;
      setSession(newSession);
      setMessages(newSession.messages);
      setPhase("chatting");
    } catch (error) {
      setErrorMessage(getFirebaseSyncErrorMessage(error));
    } finally {
      startInFlightRef.current = false;
      setLoading(false);
    }
  };

  const handleSend = async () => {
    const text = inputText.trim();
    if (
      !text ||
      loading ||
      ending ||
      endingRef.current ||
      sendInFlightRef.current ||
      phase !== "chatting" ||
      !session ||
      session.status !== "active" ||
      activeSessionIdRef.current !== session.id
    ) return;

    sendInFlightRef.current = true;
    setInputText("");
    setLoading(true);
    setErrorMessage("");
    setRetryContext(null);
    suggestionRequestRef.current += 1;
    setReplySuggestions([]);
    setSuggestionsError("");
    setSuggestionsLoading(false);
    const userMessageId = `local-user-${Date.now()}`;
    const userTimestamp = Date.now();
    setMessages((current) => [
      ...current,
      {
        id: userMessageId,
        role: "user",
        text,
        timestamp: userTimestamp,
      },
    ]);
    try {
      const savedUserMessage = await saveTutorSessionMessage(uid, session.id, {
        role: "user",
        text,
        timestamp: userTimestamp,
      });
      if (!savedUserMessage) {
        handleInactiveSession(session.id);
        sendInFlightRef.current = false;
        setLoading(false);
        return;
      }
      setMessages((current) =>
        current.map((message) =>
          message.id === userMessageId ? savedUserMessage : message
        )
      );
    } catch (error) {
      setHistoryError(getFirebaseSyncErrorMessage(error));
    }

    try {
      if (
        endingRef.current ||
        activeSessionIdRef.current !== session.id ||
        phase !== "chatting"
      ) return;

      const response = await getTutorResponse(
        text,
        messages,
        session,
        speakingPractice
      );
      if (
        endingRef.current ||
        activeSessionIdRef.current !== session.id ||
        phase !== "chatting"
      ) return;

      const assistantTimestamp = Date.now();
      setRetryContext(null);
      const assistantMessageId = `local-model-${assistantTimestamp}`;
      const localAssistantMessage = {
        id: assistantMessageId,
        role: "model",
        text: response.text,
        speechText: response.speechText,
        timestamp: assistantTimestamp,
      };
      setMessages((current) => [...current, localAssistantMessage]);
      const savedAssistantMessage = await saveTutorSessionMessage(
        uid,
        session.id,
        {
          role: "model",
          text: response.text,
          speechText: response.speechText,
          timestamp: assistantTimestamp,
        }
      );
      if (!savedAssistantMessage) {
        setMessages((current) =>
          current.filter((message) => message.id !== assistantMessageId)
        );
        handleInactiveSession(session.id);
        return;
      }
      setMessages((current) =>
        current.map((message) =>
          message.id === assistantMessageId ? savedAssistantMessage : message
        )
      );
    } catch (error) {
      if (
        endingRef.current ||
        activeSessionIdRef.current !== session.id ||
        phase !== "chatting"
      ) return;
      setErrorMessage(formatTutorError(error));
      setRetryContext({
        text,
        history: messages,
        speakingPractice,
      });
    } finally {
      sendInFlightRef.current = false;
      setLoading(false);
    }
  };

  const handleRetryTutorReply = async () => {
    if (
      !retryContext ||
      !session ||
      loading ||
      ending ||
      endingRef.current ||
      sendInFlightRef.current ||
      session.status !== "active" ||
      activeSessionIdRef.current !== session.id
    ) return;
    sendInFlightRef.current = true;
    setLoading(true);
    setErrorMessage("");
    try {
      const response = await getTutorResponse(
        retryContext.text,
        retryContext.history,
        session,
        Boolean(retryContext.speakingPractice)
      );
      if (
        endingRef.current ||
        activeSessionIdRef.current !== session.id ||
        phase !== "chatting"
      ) return;
      const timestamp = Date.now();
      const localId = `local-model-${timestamp}`;
      setMessages((current) => [
        ...current,
        {
          id: localId,
          role: "model",
          text: response.text,
          speechText: response.speechText,
          timestamp,
        },
      ]);
      setRetryContext(null);
      const savedMessage = await saveTutorSessionMessage(uid, session.id, {
        role: "model",
        text: response.text,
        speechText: response.speechText,
        timestamp,
      });
      if (!savedMessage) {
        setMessages((current) =>
          current.filter((message) => message.id !== localId)
        );
        handleInactiveSession(session.id);
        return;
      }
      setMessages((current) =>
        current.map((message) =>
          message.id === localId ? savedMessage : message
        )
      );
    } catch (error) {
      setErrorMessage(formatTutorError(error));
    } finally {
      sendInFlightRef.current = false;
      setLoading(false);
    }
  };

  const runAnalysis = async (
    activeSession,
    currentMessages,
    completionPromise = Promise.resolve()
  ) => {
    setLoading(true);
    setErrorMessage("");
    try {
      const userMessages = currentMessages
        .filter((message) => message.role === "user")
        .map((message) => message.text);
      const result = await evaluateTutorSession(
        activeSession.topic,
        userMessages,
        activeSession.cefrLevel || cefrLevel
      );
      if (activeSessionIdRef.current !== activeSession.id) return;
      setAnalysis(result);
      completionPromise
        .then(() =>
          saveTutorSessionAnalysis(uid, activeSession.id, result)
        )
        .catch((error) => {
          if (activeSessionIdRef.current === activeSession.id) {
            setHistoryError(getFirebaseSyncErrorMessage(error));
          }
        });
    } catch (error) {
      if (activeSessionIdRef.current === activeSession.id) {
        setErrorMessage(formatTutorError(error));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleEnd = () => {
    if (
      ending ||
      endingRef.current ||
      sendInFlightRef.current ||
      loading ||
      phase !== "chatting" ||
      !session ||
      session.status !== "active" ||
      activeSessionIdRef.current !== session.id
    ) return;
    if (!messages.some((message) => message.role === "user")) {
      Alert.alert(
        "Chưa có nội dung để phân tích",
        "Hãy gửi ít nhất một câu tiếng Anh trước khi kết thúc buổi luyện."
      );
      return;
    }

    Alert.alert(
      "Kết thúc buổi luyện?",
      "Gia sư AI sẽ khóa phiên và phân tích các câu tiếng Anh của bạn.",
      [
        { text: "Tiếp tục", style: "cancel" },
        {
          text: "Kết thúc",
          style: "destructive",
          onPress: async () => {
            if (
              endingRef.current ||
              sendInFlightRef.current ||
              activeSessionIdRef.current !== session.id
            ) return;
            endingRef.current = true;
            setEnding(true);
            suggestionRequestRef.current += 1;
            setSuggestionsLoading(false);
            setErrorMessage("");
            setPhase("review");
            const completionPromise = completeTutorSession(uid, session.id);
            completionPromise.catch((error) => {
              if (activeSessionIdRef.current === session.id) {
                setHistoryError(getFirebaseSyncErrorMessage(error));
              }
            });
            try {
              await runAnalysis(session, messages, completionPromise);
            } finally {
              setEnding(false);
            }
          },
        },
      ]
    );
  };

  const handleRetryAnalysis = () => runAnalysis(session, messages);

  const handleSuggestReplies = async () => {
    if (
      !session ||
      suggestionsLoading ||
      loading ||
      ending ||
      endingRef.current ||
      phase !== "chatting" ||
      session.status !== "active" ||
      activeSessionIdRef.current !== session.id
    ) return;
    const requestId = suggestionRequestRef.current + 1;
    suggestionRequestRef.current = requestId;
    setSuggestionsLoading(true);
    setSuggestionsError("");
    try {
      const suggestions = await suggestTutorReplies(
        session.topic,
        messages.map(({ role, text }) => ({ role, text })),
        session.cefrLevel || cefrLevel
      );
      if (suggestionRequestRef.current === requestId) {
        setReplySuggestions(suggestions);
      }
    } catch (error) {
      if (suggestionRequestRef.current === requestId) {
        setSuggestionsError(formatTutorError(error));
      }
    } finally {
      if (suggestionRequestRef.current === requestId) {
        setSuggestionsLoading(false);
      }
    }
  };

  const handleNewSession = () => {
    activeSessionIdRef.current = null;
    startInFlightRef.current = false;
    sendInFlightRef.current = false;
    endingRef.current = false;
    suggestionRequestRef.current += 1;
    setPhase("setup");
    setTopic("");
    setSession(null);
    setMessages([]);
    setAnalysis(null);
    setInputText("");
    setErrorMessage("");
    setEnding(false);
    setHistoryError("");
    setRetryContext(null);
    setReplySuggestions([]);
    setSuggestionsError("");
    setSuggestionsLoading(false);
  };

  const renderMessage = ({ item }) => {
    const isUser = item.role === "user";
    return (
      <View className={`my-2 max-w-[88%] ${isUser ? "self-end" : "self-start"}`}>
        <View
          className={`rounded-2xl px-4 py-3 ${
            isUser
              ? "rounded-tr-sm bg-emerald-600"
              : "rounded-tl-sm border border-slate-200 bg-white"
          }`}
        >
          <Text className={isUser ? "text-base text-white" : "text-base text-slate-800"}>
            {item.text}
          </Text>
        </View>
        {!isUser ? (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Nghe đọc mẫu"
            onPress={() => {
              const sample = item.speechText || item.text;
              if (sample) {
                Speech.stop();
                Speech.speak(sample, { language: "en-US", rate: 0.88 });
              }
            }}
            className="mt-1 self-start flex-row items-center rounded-lg px-2 py-1"
          >
            <Ionicons name="volume-medium-outline" size={15} color={colors.accent} />
            <Text className="ml-1 text-[11px] font-semibold text-emerald-700">
              Nghe đọc mẫu
            </Text>
          </TouchableOpacity>
        ) : null}
      </View>
    );
  };

  const renderSetup = () => (
    <ScrollView
      className="flex-1"
      contentContainerStyle={{
        flexGrow: 1,
        justifyContent: "flex-start",
        padding: 22,
        paddingTop: 24,
        paddingBottom: insets.bottom + 24,
      }}
      keyboardShouldPersistTaps="handled"
    >
      <IconBadge icon="chatbubbles-outline" tone="accent" size={54} iconSize={27} style={{ marginBottom: 16 }} />
      <Text className="text-2xl font-extrabold text-slate-800">Gia sư AI</Text>
      <Text className="mt-2 text-sm leading-6 text-slate-500">
        Luyện hội thoại tiếng Anh theo chủ đề. Trò chuyện tự nhiên trước, nhận phân tích lỗi sau khi kết thúc buổi học.
      </Text>
      <StatusBadge
        label={`Trình độ mục tiêu: CEFR ${cefrLevel}`}
        icon="ribbon-outline"
        tone="accent"
        style={{ marginTop: 12 }}
      />

      <AppCard style={{ marginTop: 20 }}>
        <Text className="mb-2 text-sm font-bold text-slate-800">
          Chọn chủ đề trò chuyện
        </Text>
        <TextInput
          className="min-h-12 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-800"
          placeholder="Ví dụ: My last vacation"
          placeholderTextColor="#94a3b8"
          value={topic}
          onChangeText={setTopic}
          maxLength={100}
          returnKeyType="done"
        />
        <Text className="mb-2 mt-4 text-xs font-semibold text-slate-500">
          Gợi ý nhanh
        </Text>
        <View className="flex-row flex-wrap">
          {TOPIC_SUGGESTIONS.map((suggestion) => (
            <TouchableOpacity
              key={suggestion}
              onPress={() => setTopic(suggestion)}
              className={`mb-2 mr-2 rounded-full border px-3 py-2 ${
                topic === suggestion
                  ? "border-emerald-600 bg-emerald-50"
                  : "border-slate-200 bg-white"
              }`}
            >
              <Text className={`text-xs font-semibold ${
                topic === suggestion ? "text-emerald-700" : "text-slate-600"
              }`}>{suggestion}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </AppCard>

      {errorMessage ? (
        <Text className="mt-3 text-sm leading-5 text-red-600">{errorMessage}</Text>
      ) : null}
      <AppButton
        title="Bắt đầu luyện hội thoại"
        icon="play"
        onPress={handleStart}
        loading={loading}
        style={{ marginTop: spacing.md }}
      />
    </ScrollView>
  );

  const renderReview = () => (
    <ScrollView
      className="flex-1"
      contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 24 }}
    >
      <StatusBadge label="Buổi luyện đã kết thúc" icon="checkmark-circle" tone="success" />
      <Text className="mt-1 text-2xl font-extrabold text-slate-800">{session?.topic}</Text>
      <Text className="mt-1 text-xs font-semibold text-emerald-700">
        Đánh giá theo chuẩn CEFR {session?.cefrLevel || cefrLevel}
      </Text>

      {analysis ? (
        <>
          {historyError ? (
            <Text className="mt-3 text-xs leading-5 text-amber-700">
              {historyError}
            </Text>
          ) : null}
          <AppCard style={{ marginTop: 20, alignItems: "center" }}>
            <IconBadge icon="stats-chart-outline" tone="accent" size={40} iconSize={21} />
            <Text className="text-xs font-bold uppercase text-slate-500">Điểm tổng quan</Text>
            <Text className="mt-1 text-5xl font-black text-emerald-600">
              {analysis.overallScore}
              <Text className="text-xl text-slate-400">/10</Text>
            </Text>
            <Text className="mt-3 text-center text-sm leading-6 text-slate-600">
              {analysis.overallComment}
            </Text>
          </AppCard>

          <Text className="mb-2 mt-6 text-base font-bold text-slate-800">Bạn làm tốt</Text>
          {analysis.strengths.length ? (
            analysis.strengths.map((strength, index) => (
              <View key={`strength-${index}`} className="mb-2 rounded-2xl bg-emerald-50 p-4">
                <Text className="text-sm leading-5 text-emerald-900">
                  {typeof strength === "string" ? strength : strength.text}
                </Text>
                {strength.example ? (
                  <Text className="mt-2 text-xs italic text-emerald-700">
                    “{strength.example}”
                  </Text>
                ) : null}
              </View>
            ))
          ) : (
            <Text className="text-sm text-slate-500">Tiếp tục luyện tập để xây dựng thêm điểm mạnh.</Text>
          )}

          <Text className="mb-2 mt-5 text-base font-bold text-slate-800">Câu cần cải thiện</Text>
          {analysis.mistakes.length ? (
            analysis.mistakes.map((mistake, index) => (
              <View key={`mistake-${index}`} className="mb-3 rounded-2xl border border-amber-200 bg-amber-50 p-4">
                <Text className="text-xs font-bold uppercase text-amber-800">
                  {String(mistake.type || "other").replace(/_/g, " ")}
                </Text>
                <Text className="mt-2 text-sm text-slate-500">Bạn nói: {mistake.original}</Text>
                <Text className="mt-1 text-sm font-semibold text-emerald-700">
                  Tự nhiên hơn: {mistake.correction}
                </Text>
                <Text className="mt-2 text-xs leading-5 text-slate-600">
                  {mistake.explanation}
                </Text>
              </View>
            ))
          ) : (
            <Text className="text-sm text-slate-500">Không có lỗi đáng chú ý trong buổi luyện này.</Text>
          )}

          <Text className="mb-2 mt-5 text-base font-bold text-slate-800">
            Mẫu câu nên luyện thêm
          </Text>
          {analysis.suggestedPhrases.map((phrase, index) => (
            <View key={`phrase-${index}`} className="mb-2 rounded-xl bg-white p-3">
              <Text className="text-sm text-slate-700">{phrase}</Text>
            </View>
          ))}
        </>
      ) : (
        <View className="mt-6 rounded-2xl border border-slate-200 bg-white p-5">
          {loading ? (
            <View className="items-center py-4">
              <ActivityIndicator size="large" color={colors.accent} />
              <Text className="mt-3 text-sm text-slate-600">Đang phân tích buổi luyện...</Text>
              {historyError ? (
                <Text className="mt-3 text-center text-xs leading-5 text-amber-700">
                  {historyError}
                </Text>
              ) : null}
            </View>
          ) : (
            <>
              <Text className="text-sm leading-5 text-red-600">
                {errorMessage || "Chưa thể tạo bản phân tích."}
              </Text>
              <TouchableOpacity
                onPress={handleRetryAnalysis}
                className="mt-4 items-center rounded-xl bg-emerald-600 py-3"
              >
                <Text className="font-semibold text-white">Thử phân tích lại</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      )}

      <AppButton
        title="Bắt đầu chủ đề mới"
        icon="add"
        onPress={handleNewSession}
        disabled={loading}
        style={{ marginTop: 24 }}
      />
    </ScrollView>
  );

  return (
    <View className="flex-1 bg-slate-50" style={{ paddingTop: insets.top }}>
      {phase === "setup" ? renderSetup() : null}
      {phase === "review" ? renderReview() : null}
      {phase === "chatting" ? (
        <>
          <AppHeader
            title="Gia sư AI"
            subtitle={`Chủ đề: ${session?.topic} · CEFR ${session?.cefrLevel || cefrLevel} · English only`}
            right={
              <TouchableOpacity
                accessibilityRole="button"
                onPress={handleEnd}
                disabled={ending || loading}
                className="flex-row items-center rounded-xl bg-red-50 px-3 py-2"
                style={{ opacity: ending || loading ? 0.55 : 1 }}
              >
                <Ionicons name="stop-circle-outline" size={16} color={colors.danger} />
                <Text className="ml-1 text-xs font-bold text-red-600">
                  {ending ? "Đang kết thúc" : "Kết thúc"}
                </Text>
              </TouchableOpacity>
            }
          />

          {errorMessage ? (
            <View className="mx-4 mt-3 flex-row items-center justify-between rounded-xl border border-amber-200 bg-amber-50 p-3">
              <Text className="flex-1 text-xs leading-5 text-amber-800">
                {errorMessage}
              </Text>
              {retryContext ? (
                <TouchableOpacity
                  onPress={handleRetryTutorReply}
                  disabled={loading}
                  className="ml-3 rounded-lg bg-amber-100 px-3 py-2"
                >
                  <Text className="text-xs font-bold text-amber-800">
                    Thử lại
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}
          {historyError ? (
            <View className="mx-4 mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3">
              <Text className="text-xs leading-5 text-amber-800">{historyError}</Text>
            </View>
          ) : null}
          <View className="flex-row items-center justify-between px-4 pt-3">
            <Text className="text-xs text-slate-500">
              Gợi ý theo CEFR {session?.cefrLevel || cefrLevel}
            </Text>
            <View className="flex-row">
              <TouchableOpacity
                onPress={() => setSpeakingPractice((active) => !active)}
                disabled={loading || ending}
                className={`mr-2 rounded-xl px-3 py-2 ${
                  speakingPractice ? "bg-indigo-100" : "bg-slate-100"
                }`}
              >
                <Text
                  className={`text-xs font-bold ${
                    speakingPractice ? "text-indigo-700" : "text-slate-600"
                  }`}
                >
                  {speakingPractice ? "Đang luyện nói" : "Luyện nói nhanh"}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleSuggestReplies}
                disabled={suggestionsLoading || loading || ending}
                className="rounded-xl bg-emerald-50 px-3 py-2"
                style={{
                  opacity: suggestionsLoading || loading || ending ? 0.55 : 1,
                }}
              >
                {suggestionsLoading ? (
                  <ActivityIndicator size="small" color={colors.accent} />
                ) : (
                  <Text className="text-xs font-bold text-emerald-700">
                    Gợi ý câu trả lời
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
          {speakingPractice ? (
            <Text className="px-4 pt-1 text-[11px] leading-4 text-slate-500">
              Đọc câu trong hội thoại, rồi nhập lại câu bạn vừa luyện để nhận góp ý nhanh.
            </Text>
          ) : null}
          {suggestionsError ? (
            <View className="mx-4 mt-2 flex-row items-center justify-between rounded-xl bg-amber-50 p-3">
              <Text className="flex-1 text-xs leading-5 text-amber-800">
                {suggestionsError}
              </Text>
              <TouchableOpacity onPress={handleSuggestReplies} className="ml-2">
                <Text className="text-xs font-bold text-amber-800">Thử lại</Text>
              </TouchableOpacity>
            </View>
          ) : null}
          {replySuggestions.length ? (
            <ScrollView
              horizontal
              keyboardShouldPersistTaps="handled"
              showsHorizontalScrollIndicator={false}
              className="max-h-24 px-4 pt-2"
            >
              {replySuggestions.map((suggestion, index) => (
                <TouchableOpacity
                  key={`${suggestion.text}-${index}`}
                  onPress={() => setInputText(suggestion.text)}
                  className="mr-2 max-w-64 rounded-2xl border border-emerald-100 bg-white px-3 py-2"
                >
                  <Text className="text-xs font-semibold text-slate-800">
                    {suggestion.text}
                  </Text>
                  <Text className="mt-1 text-[11px] text-slate-500">
                    {suggestion.translation}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          ) : null}

          <KeyboardAvoidingView
            className="flex-1"
            behavior={Platform.OS === "ios" ? "padding" : undefined}
          >
            <FlatList
              ref={listRef}
              data={messages}
              keyExtractor={(item) => item.id}
              renderItem={renderMessage}
              contentContainerStyle={{ flexGrow: 1, padding: 16 }}
              onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
              ListEmptyComponent={
                <View className="items-center py-10">
                  <IconBadge icon="chatbubbles-outline" tone="accent" size={52} iconSize={26} />
                  <Text className="mt-2 text-sm font-bold text-slate-700">
                    Bắt đầu cuộc trò chuyện
                  </Text>
                  <Text className="mt-1 text-center text-xs text-slate-500">
                    Trả lời câu hỏi mở đầu bằng tiếng Anh.
                  </Text>
                </View>
              }
            />
            {loading ? (
              <View className="px-5 pb-3">
                <View className="self-start rounded-2xl border border-slate-100 bg-white p-3">
                  <View className="mb-2 h-3 w-36 rounded-full bg-slate-200" />
                  <View className="h-3 w-24 rounded-full bg-slate-200" />
                </View>
                <View className="mt-2 flex-row items-center">
                  <ActivityIndicator size="small" color={colors.accent} />
                  <Text className="ml-2 text-xs text-slate-500">
                    Gia sư đang phản hồi bằng tiếng Anh...
                  </Text>
                </View>
              </View>
            ) : null}
            <View
              className="flex-row items-end border-t border-slate-200 bg-white p-3"
              style={{ paddingBottom: Math.max(insets.bottom, 12) }}
            >
              <TextInput
                className="mr-2 max-h-24 flex-1 rounded-2xl bg-slate-100 px-4 py-3 text-sm text-slate-800"
                placeholder={
                  speakingPractice
                    ? "Nhập câu bạn vừa luyện nói..."
                    : "Reply in English..."
                }
                placeholderTextColor="#94a3b8"
                value={inputText}
                onChangeText={setInputText}
                multiline
                editable={!loading && !ending}
              />
              <TouchableOpacity
                onPress={handleSend}
                disabled={!inputText.trim() || loading || ending}
                className="h-11 w-11 items-center justify-center rounded-2xl bg-emerald-600"
                style={{ opacity: !inputText.trim() || loading || ending ? 0.45 : 1 }}
              >
                {loading ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <Ionicons name="send" size={17} color="#ffffff" />
                )}
              </TouchableOpacity>
            </View>
          </KeyboardAvoidingView>
        </>
      ) : null}
    </View>
  );
};

export default TutorScreen;
