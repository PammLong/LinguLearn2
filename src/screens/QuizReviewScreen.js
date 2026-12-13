import React from "react";
import {
  ScrollView,
  StatusBar,
  Text,
  View,
} from "react-native";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import {
  AppButton,
  AppCard,
  AppHeader,
  EmptyStateView,
  ScreenContainer,
  StatusBadge,
} from "../components/ui";
import { colors, spacing } from "../theme/tokens";

const QUESTION_TYPES = {
  multiple_choice: {
    label: "Trắc nghiệm",
    icon: "checkmark-circle-outline",
  },
  fill_in_blank: {
    label: "Điền từ",
    icon: "create-outline",
  },
  translation_en_vi: {
    label: "Dịch nghĩa",
    icon: "language-outline",
  },
};

const asArray = (value) => {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== "object") return [];
  return Object.entries(value)
    .sort(([first], [second]) => Number(first) - Number(second))
    .map(([, item]) => item);
};

const formatTimestamp = (timestamp) => {
  if (!timestamp) return "Không ghi nhận thời gian";
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "Không ghi nhận thời gian";
  return date.toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const formatDuration = (durationMs) => {
  if (typeof durationMs !== "number" || durationMs < 0) {
    return "Không ghi nhận thời lượng";
  }
  const totalSeconds = Math.round(durationMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return minutes > 0 ? `${minutes} phút ${seconds} giây` : `${seconds} giây`;
};

const getReviewItems = (exercise) => {
  const questions = asArray(exercise.questions);
  const evaluations = asArray(exercise.evaluations);
  const savedAnswers = asArray(exercise.answers);
  const details = evaluations.length ? evaluations : savedAnswers;
  if (!details.length) return [];

  const questionsById = new Map(
    questions
      .filter((question) => question && typeof question === "object")
      .map((question) => [question.id || question.questionId, question])
  );

  return details
    .filter((detail) => detail && typeof detail === "object")
    .map((detail, index) => {
      const question =
        questionsById.get(detail.questionId || detail.id) || questions[index] || {};
      return {
        ...question,
        ...detail,
        id: detail.id || detail.questionId || question.id || `question-${index}`,
        type: detail.type || question.type || "multiple_choice",
        prompt: detail.prompt || question.prompt || "",
        acceptedAnswers: Array.isArray(detail.acceptedAnswers)
          ? detail.acceptedAnswers
          : Array.isArray(question.acceptedAnswers)
            ? question.acceptedAnswers
            : [],
      };
    });
};

export const QuizReviewScreen = () => {
  const navigation = useNavigation();
  const route = useRoute();
  const insets = useSafeAreaInsets();
  const exercise = route.params?.exercise || {};
  const reviewItems = getReviewItems(exercise);
  const total = Number(exercise.totalQuestions) || reviewItems.length || 0;
  const score = Number(exercise.score) || 0;
  const correctCount = reviewItems.filter((item) => item.isCorrect === true).length;
  const hasEvaluationDetails = reviewItems.some(
    (item) => typeof item.isCorrect === "boolean"
  );
  const percentage =
    total > 0
      ? Math.round(
          ((hasEvaluationDetails ? correctCount : score) / total) * 100
        )
      : 0;

  const handleRetry = () => {
    navigation.navigate("MainTabs", {
      screen: "Quiz",
      params: {
        topic: exercise.topic || "Ngữ pháp",
        level: exercise.level || "A1",
        numQuestions: total,
        autoStart: true,
        retryAt: Date.now(),
      },
    });
  };

  return (
    <ScreenContainer>
      <StatusBar barStyle="dark-content" />
      <AppHeader
        title="Chi tiết bài kiểm tra"
        subtitle={exercise.topic || "Trắc nghiệm tổng hợp"}
        onBack={() => navigation.goBack()}
      />
      <ScrollView
        contentContainerStyle={{
          padding: spacing.lg,
          paddingBottom: Math.max(insets.bottom, spacing.lg) + spacing.xl,
        }}
        showsVerticalScrollIndicator={false}
      >
        <AppCard style={{ marginBottom: spacing.lg }}>
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <View
              style={{
                width: 48,
                height: 48,
                borderRadius: 16,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: colors.primaryLight,
                marginRight: spacing.md,
              }}
            >
              <Ionicons name="reader-outline" size={24} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.textPrimary, fontSize: 17, fontWeight: "700" }}>
                {exercise.topic || "Trắc nghiệm tổng hợp"}
              </Text>
              <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 3 }}>
                {formatTimestamp(exercise.timestamp)}
              </Text>
            </View>
            <StatusBadge label={`CEFR ${exercise.level || "B1"}`} tone="primary" />
          </View>

          <View
            style={{
              flexDirection: "row",
              borderTopWidth: 1,
              borderTopColor: colors.border,
              marginTop: spacing.lg,
              paddingTop: spacing.lg,
            }}
          >
            <View style={{ flex: 1, alignItems: "center" }}>
              <Text style={{ color: colors.textMuted, fontSize: 12 }}>Điểm số</Text>
              <Text style={{ color: colors.textPrimary, fontSize: 21, fontWeight: "800", marginTop: 3 }}>
                {Number.isInteger(score) ? score : score.toFixed(1)}/{total || "—"}
              </Text>
            </View>
            <View style={{ flex: 1, alignItems: "center", borderLeftWidth: 1, borderLeftColor: colors.border }}>
              <Text style={{ color: colors.textMuted, fontSize: 12 }}>Tỷ lệ đúng</Text>
              <Text style={{ color: colors.primary, fontSize: 21, fontWeight: "800", marginTop: 3 }}>
                {percentage}%
              </Text>
            </View>
            <View style={{ flex: 1, alignItems: "center", borderLeftWidth: 1, borderLeftColor: colors.border }}>
              <Text style={{ color: colors.textMuted, fontSize: 12 }}>Thời lượng</Text>
              <Text style={{ color: colors.textPrimary, fontSize: 12, fontWeight: "700", textAlign: "center", marginTop: 7 }}>
                {formatDuration(exercise.durationMs)}
              </Text>
            </View>
          </View>
          {reviewItems.length > 0 ? (
            <Text style={{ color: colors.textSecondary, fontSize: 12, textAlign: "center", marginTop: spacing.md }}>
              {correctCount}/{total} câu đúng
            </Text>
          ) : null}
        </AppCard>

        {reviewItems.length === 0 ? (
          <AppCard>
            <EmptyStateView
              icon="document-text-outline"
              title="Chưa có chi tiết câu hỏi"
              description="Bài làm này được lưu theo định dạng cũ chỉ có điểm tổng. Những bài kiểm tra mới sẽ lưu đầy đủ câu hỏi và phần giải thích."
            />
          </AppCard>
        ) : (
          reviewItems.map((item, index) => {
            const typeInfo = QUESTION_TYPES[item.type] || {
              label: "Câu hỏi",
              icon: "help-circle-outline",
            };
            const partial = !item.isCorrect && Number(item.score) > 0;
            const correctAnswer =
              item.referenceAnswer || item.correctAnswer || item.answer;
            const explanation = item.feedback || item.explanation;

            return (
              <AppCard key={`${item.id}-${index}`} style={{ marginBottom: spacing.md }}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: spacing.md }}>
                  <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: "700" }}>
                    CÂU {index + 1}
                  </Text>
                  <StatusBadge
                    label={
                      item.isCorrect === true
                        ? "Đúng"
                        : partial
                          ? `Một phần (${Math.round(Number(item.score) * 100)}%)`
                          : item.isCorrect === false
                            ? "Chưa đúng"
                            : "Chưa có kết quả"
                    }
                    tone={
                      item.isCorrect === true
                        ? "success"
                        : partial
                          ? "warning"
                          : item.isCorrect === false
                            ? "danger"
                            : "neutral"
                    }
                    icon={item.isCorrect ? "checkmark-circle-outline" : "alert-circle-outline"}
                  />
                </View>

                <View style={{ flexDirection: "row", alignItems: "center", marginBottom: spacing.sm }}>
                  <Ionicons name={typeInfo.icon} size={16} color={colors.primary} />
                  <Text style={{ color: colors.primary, fontSize: 12, fontWeight: "700", marginLeft: spacing.xs }}>
                    {typeInfo.label}
                  </Text>
                </View>

                <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: "600", lineHeight: 23, marginBottom: spacing.md }}>
                  {item.prompt || "Không có nội dung câu hỏi trong bản ghi này."}
                </Text>

                <Text style={labelStyle}>Câu trả lời của bạn</Text>
                <Text style={valueStyle}>
                  {item.userAnswer || "Không có dữ liệu"}
                </Text>

                {correctAnswer ? (
                  <>
                    <Text style={labelStyle}>
                      {item.type === "translation_en_vi"
                        ? "Bản dịch tham khảo"
                        : "Đáp án chuẩn"}
                    </Text>
                    <Text style={[valueStyle, { color: colors.success }]}>
                      {correctAnswer}
                      {item.type === "fill_in_blank" && item.acceptedAnswers.length
                        ? ` (cũng chấp nhận: ${item.acceptedAnswers.join(", ")})`
                        : ""}
                    </Text>
                  </>
                ) : null}

                {explanation ? (
                  <>
                    <Text style={labelStyle}>
                      {item.feedback ? "Nhận xét / giải thích" : "Giải thích"}
                    </Text>
                    <Text style={[valueStyle, { color: colors.textSecondary, marginBottom: 0 }]}>
                      {explanation}
                    </Text>
                  </>
                ) : null}
              </AppCard>
            );
          })
        )}

        {reviewItems.length > 0 ? (
          <AppButton
            title="Làm lại tương tự"
            icon="refresh-outline"
            onPress={handleRetry}
            style={{ marginTop: spacing.xs }}
          />
        ) : null}
        <AppButton
          title="Về trang chủ"
          icon="home-outline"
          variant="secondary"
          onPress={() => navigation.navigate("MainTabs", { screen: "Home" })}
          style={{ marginTop: spacing.sm }}
        />
      </ScrollView>
    </ScreenContainer>
  );
};

const labelStyle = {
  color: colors.textMuted,
  fontSize: 12,
  marginBottom: spacing.xs,
};

const valueStyle = {
  color: colors.textPrimary,
  fontSize: 14,
  lineHeight: 21,
  marginBottom: spacing.md,
};

export default QuizReviewScreen;
