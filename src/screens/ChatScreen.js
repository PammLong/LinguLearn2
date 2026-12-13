import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { auth } from "../services/firebaseConfig";
import { getFirebaseSyncErrorMessage } from "../services/firebaseError";
import { useAuthStore } from "../store/useAuthStore";
import { subscribeToLearnerMistakeProfile } from "../services/learnerProfileService";
import {
  clearChatAIHistory,
  createChatAIMessageWrite,
  subscribeToChatAIMessages,
} from "../services/chatService";
import { generalChat } from "../services/llmService";
import { Ionicons } from "@expo/vector-icons";
import {
  AppHeader,
  EmptyStateView,
} from "../components/ui";
import { colors } from "../theme/tokens";

const QUICK_PROMPTS = [
  "Giải thích thì hiện tại hoàn thành",
  "Cho ví dụ về câu điều kiện",
  "Dịch câu này tự nhiên sang tiếng Anh",
];

const mergeMessages = (currentMessages, incomingMessages) => {
  if (incomingMessages.length === 0) return [];
  const byId = new Map(currentMessages.map((message) => [message.id, message]));
  incomingMessages.forEach((message) => byId.set(message.id, message));
  return Array.from(byId.values()).sort(
    (first, second) => (first.timestamp || 0) - (second.timestamp || 0)
  );
};

export const ChatScreen = () => {
  const insets = useSafeAreaInsets();
  const flatListRef = useRef(null);
  const storeUser = useAuthStore((state) => state.user);
  const cefrLevel = useAuthStore((state) => state.currentLevel);
  const uid = auth.currentUser?.uid || storeUser?.uid;
  const [messages, setMessages] = useState([]);
  const [inputText, setInputText] = useState("");
  const [loading, setLoading] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [aiError, setAiError] = useState("");
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyRetry, setHistoryRetry] = useState(0);
  const [mistakeProfile, setMistakeProfile] = useState({
    counts: {},
    examples: {},
  });

  useEffect(() => {
    setMessages([]);
    if (!uid) {
      setHistoryLoading(false);
      setHistoryError("Đăng nhập để lưu và xem lại lịch sử Chat AI.");
      return undefined;
    }

    setHistoryLoading(true);
    setHistoryError("");
    return subscribeToChatAIMessages(
      uid,
      (incomingMessages) => {
        setMessages((currentMessages) =>
          mergeMessages(currentMessages, incomingMessages)
        );
        setHistoryLoading(false);
      },
      () => {
        setHistoryLoading(false);
        setHistoryError("Không thể tải lịch sử. Kiểm tra mạng hoặc quyền Firebase.");
      }
    );
  }, [uid, historyRetry]);

  useEffect(() => {
    if (!uid) {
      setMistakeProfile({ counts: {}, examples: {} });
      return undefined;
    }
    return subscribeToLearnerMistakeProfile(
      uid,
      setMistakeProfile,
      (error) => console.error("Không thể tải điểm yếu cho Chat AI:", error)
    );
  }, [uid]);

  const handleClearHistory = () => {
    Alert.alert("Xóa đoạn chat?", "Toàn bộ lịch sử Chat AI sẽ bị xóa.", [
      { text: "Hủy", style: "cancel" },
      {
        text: "Xóa",
        style: "destructive",
        onPress: async () => {
          try {
            await clearChatAIHistory(uid);
            setMessages([]);
            setHistoryError("");
          } catch (error) {
            Alert.alert(
              "Không thể xóa lịch sử",
              error.message || "Kiểm tra kết nối và quyền truy cập Firebase."
            );
          }
        },
      },
    ]);
  };

  const handleSend = async () => {
    const text = inputText.trim();
    if (!text || loading) return;
    if (!uid) {
      Alert.alert("Cần đăng nhập", "Đăng nhập để sử dụng Chat AI và lưu lịch sử.");
      return;
    }

    setInputText("");
    setLoading(true);
    setAiError("");
    try {
      const userWrite = createChatAIMessageWrite(uid, {
        role: "user",
        text,
      });
      setMessages((current) => mergeMessages(current, [userWrite.message]));
      userWrite.persistence.catch((error) => {
        console.error("Không thể lưu tin nhắn Chat AI:", error);
        setHistoryError(getFirebaseSyncErrorMessage(error));
      });

      const response = await generalChat(
        text,
        messages.map(({ role, text: messageText }) => ({
          role,
          text: messageText,
        })),
        cefrLevel,
        mistakeProfile
      );
      const assistantWrite = createChatAIMessageWrite(uid, {
        role: "model",
        text: response.reply,
        correctedGrammar: response.correctedGrammar,
        explanation: response.explanation,
      });
      setMessages((current) =>
        mergeMessages(current, [assistantWrite.message])
      );
      assistantWrite.persistence.catch((error) => {
        console.error("Không thể lưu phản hồi Chat AI:", error);
        setHistoryError(getFirebaseSyncErrorMessage(error));
      });
    } catch (error) {
      console.error("Lỗi Chat AI:", error);
      setInputText(text);
      setAiError(
        error.message?.includes("Network request failed")
          ? "Không có kết nối mạng. Kiểm tra internet rồi thử lại."
          : error.message || "Đã có lỗi xảy ra. Vui lòng thử lại."
      );
    } finally {
      setLoading(false);
    }
  };

  const renderMessage = ({ item }) => {
    const isUser = item.role === "user";
    return (
      <View
        className={`my-2 max-w-[88%] ${
          isUser ? "self-end items-end" : "self-start items-start"
        }`}
      >
        <View
          className={`rounded-2xl px-4 py-3 ${
            isUser
              ? "bg-blue-600 rounded-tr-sm"
              : "bg-white border border-slate-200 rounded-tl-sm"
          }`}
        >
          <Text className={isUser ? "text-white text-base" : "text-slate-800 text-base"}>
            {item.text}
          </Text>
        </View>
        {!isUser && (item.correctedGrammar || item.explanation) ? (
          <View className="w-full mt-2 rounded-xl border border-amber-200 bg-amber-50 p-3">
            {item.correctedGrammar ? (
              <Text className="text-sm font-semibold text-emerald-700">
                Gợi ý: {item.correctedGrammar}
              </Text>
            ) : null}
            {item.explanation ? (
              <Text className="mt-1 text-xs leading-5 text-slate-600">
                {item.explanation}
              </Text>
            ) : null}
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <View className="flex-1 bg-slate-50" style={{ paddingTop: insets.top }}>
      <AppHeader
        title="Chat AI"
        subtitle="Hỏi đáp, ngữ pháp, từ vựng hoặc trò chuyện"
        right={
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Làm mới đoạn chat"
            onPress={handleClearHistory}
            disabled={!messages.length || loading}
            className="h-10 w-10 items-center justify-center rounded-xl bg-slate-100"
            style={{ opacity: !messages.length || loading ? 0.45 : 1 }}
          >
            <Ionicons name="refresh-outline" size={19} color={colors.textSecondary} />
          </TouchableOpacity>
        }
      />

      {historyError ? (
        <View className="mx-4 mt-3 flex-row items-center justify-between rounded-xl border border-amber-200 bg-amber-50 p-3">
          <Text className="flex-1 text-xs leading-5 text-amber-800">
            {historyError}
          </Text>
          <TouchableOpacity
            onPress={() => setHistoryRetry((value) => value + 1)}
            className="ml-3 rounded-lg bg-amber-100 px-3 py-2"
          >
            <Text className="text-xs font-bold text-amber-800">Thử lại</Text>
          </TouchableOpacity>
        </View>
      ) : null}
      {aiError ? (
        <View className="mx-4 mt-3 flex-row items-center justify-between rounded-xl border border-red-100 bg-red-50 p-3">
          <Text className="flex-1 text-xs leading-5 text-red-700">{aiError}</Text>
          <TouchableOpacity
            onPress={handleSend}
            disabled={!inputText.trim() || loading}
            className="ml-3 rounded-lg bg-red-100 px-3 py-2"
          >
            <Text className="text-xs font-bold text-red-700">Thử lại</Text>
          </TouchableOpacity>
        </View>
      ) : null}
      {!messages.length && !historyLoading ? (
        <View className="flex-row flex-wrap px-4 pt-3">
          {QUICK_PROMPTS.map((prompt) => (
            <TouchableOpacity
              key={prompt}
              onPress={() => {
                setInputText(prompt);
                setAiError("");
              }}
              className="mb-2 mr-2 rounded-full border border-blue-100 bg-blue-50 px-3 py-2"
            >
              <Text className="text-xs font-medium text-blue-700">{prompt}</Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}

      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <FlatList
          ref={flatListRef}
          data={messages}
          keyExtractor={(item) => item.id}
          renderItem={renderMessage}
          contentContainerStyle={{
            flexGrow: 1,
            justifyContent: messages.length ? "flex-start" : "center",
            paddingHorizontal: 16,
            paddingVertical: 12,
          }}
          onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: true })}
          ListEmptyComponent={
            historyLoading ? (
              <View className="w-full px-3 py-8">
                {[0, 1, 2].map((item) => (
                  <View
                    key={item}
                    className={`mb-4 h-14 rounded-2xl bg-slate-200 ${
                      item === 1 ? "self-end w-3/4" : "self-start w-5/6"
                    }`}
                  />
                ))}
              </View>
            ) : (
              <View className="items-center px-6 py-10">
                <EmptyStateView
                  icon="chatbubble-ellipses-outline"
                  title="Bạn muốn tìm hiểu điều gì?"
                  description="Hỏi bằng tiếng Việt hoặc tiếng Anh. Chat AI sẽ trả lời theo ngôn ngữ và ngữ cảnh của bạn."
                  tone="primary"
                />
              </View>
            )
          }
        />
        {loading ? (
          <View className="flex-row items-center px-5 pb-2">
            <ActivityIndicator size="small" color={colors.primary} />
            <Text className="ml-2 text-xs text-slate-500">Chat AI đang trả lời...</Text>
          </View>
        ) : null}
        <View
          className="flex-row items-end border-t border-slate-200 bg-white p-3"
          style={{ paddingBottom: Math.max(insets.bottom, 12) }}
        >
          <TextInput
            className="mr-2 max-h-24 flex-1 rounded-2xl bg-slate-100 px-4 py-3 text-sm text-slate-800"
            placeholder="Nhập câu hỏi hoặc tin nhắn..."
            placeholderTextColor="#94a3b8"
            value={inputText}
            onChangeText={(text) => {
              setInputText(text);
              setAiError("");
            }}
            multiline
            editable={!loading}
          />
          <TouchableOpacity
            onPress={handleSend}
            disabled={!inputText.trim() || loading}
            className="h-11 w-11 items-center justify-center rounded-2xl bg-blue-600"
            style={{ opacity: !inputText.trim() || loading ? 0.45 : 1 }}
          >
            {loading ? (
              <ActivityIndicator size="small" color="#ffffff" />
            ) : (
              <Ionicons name="send" size={17} color="#ffffff" />
            )}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
};

export default ChatScreen;
