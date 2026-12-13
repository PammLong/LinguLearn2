import React, { useEffect, useState } from "react";
import {
  Alert,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import { signOut } from "firebase/auth";
import { auth } from "../services/firebaseConfig";
import { updateLearnerDisplayName } from "../services/authService";
import { useAuthStore } from "../store/useAuthStore";
import { CEFR_LEVELS } from "../constants";
import {
  MISTAKE_TYPE_LABELS,
  saveLearnerCefrLevel,
  subscribeToLearnerMistakeProfile,
} from "../services/learnerProfileService";
import { subscribeToLearningStats } from "../services/progressService";
import { Ionicons } from "@expo/vector-icons";
import {
  AppButton,
  AppCard,
  IconBadge,
  ScreenContainer,
  SectionHeader,
  StatusBadge,
} from "../components/ui";
import { colors, spacing } from "../theme/tokens";

export const ProfileScreen = () => {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const user = useAuthStore((state) => state.user);
  const targetLanguage = useAuthStore((state) => state.targetLanguage);
  const currentLevel = useAuthStore((state) => state.currentLevel);
  const setCurrentLevel = useAuthStore((state) => state.setCurrentLevel);
  const updateUserProfile = useAuthStore((state) => state.updateUserProfile);
  const logout = useAuthStore((state) => state.logout);
  const uid = auth.currentUser?.uid || user?.uid;
  const displayName =
    user?.displayName ||
    auth.currentUser?.displayName ||
    user?.email?.split("@")[0] ||
    "Người học LinguLearn";
  const [savingLevel, setSavingLevel] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [displayNameInput, setDisplayNameInput] = useState(displayName);
  const [savingName, setSavingName] = useState(false);
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileError, setProfileError] = useState("");
  const [profileRetry, setProfileRetry] = useState(0);
  const [stats, setStats] = useState({
    totalXp: 0,
    accountLevel: 1,
    levelXp: 0,
    xpForNextLevel: 100,
    streakDays: 0,
    completedCount: 0,
  });
  const [statsLoading, setStatsLoading] = useState(true);
  const [statsError, setStatsError] = useState("");
  const [statsRetry, setStatsRetry] = useState(0);
  const [mistakeProfile, setMistakeProfile] = useState({
    counts: {},
    examples: {},
  });

  useEffect(() => {
    setDisplayNameInput(displayName);
  }, [displayName]);

  useEffect(() => {
    setStatsLoading(true);
    setStatsError("");
    return subscribeToLearningStats(
      uid,
      (nextStats) => {
        setStats(nextStats);
        setStatsLoading(false);
      },
      (error) => {
        console.error("Không thể tải thống kê học tập:", error);
        setStatsError("Chưa tải được thống kê học tập.");
        setStatsLoading(false);
      }
    );
  }, [uid, statsRetry]);

  useEffect(() => {
    if (!uid) {
      setMistakeProfile({ counts: {}, examples: {} });
      setProfileLoading(false);
      return undefined;
    }

    setProfileLoading(true);
    setProfileError("");
    return subscribeToLearnerMistakeProfile(
      uid,
      (profile) => {
        setMistakeProfile(profile);
        setProfileLoading(false);
      },
      (error) => {
        console.error("Không thể tải hồ sơ lỗi học tập:", error);
        setProfileError("Không thể tải hồ sơ. Kiểm tra mạng rồi thử lại.");
        setProfileLoading(false);
      }
    );
  }, [uid, profileRetry]);

  const handleSelectLevel = async (levelId) => {
    if (savingLevel || levelId === currentLevel) return;
    const previousLevel = currentLevel;
    setCurrentLevel(levelId);
    setSavingLevel(true);
    try {
      await saveLearnerCefrLevel(uid, levelId);
    } catch (error) {
      console.error("Không thể lưu cấp độ CEFR:", error);
      setCurrentLevel(previousLevel);
      Alert.alert(
        "Chưa lưu được cấp độ",
        error.message || "Kiểm tra kết nối và quyền truy cập Firebase rồi thử lại."
      );
    } finally {
      setSavingLevel(false);
    }
  };

  const mistakeEntries = Object.entries(MISTAKE_TYPE_LABELS)
    .filter(([type]) => type !== "other")
    .map(([type]) => [type, Number(mistakeProfile.counts?.[type]) || 0])
    .filter(([, count]) => count > 0)
    .sort((first, second) => Number(second[1]) - Number(first[1]))
    .concat(
      Number(mistakeProfile.counts?.other) > 0
        ? [["other", Number(mistakeProfile.counts.other)]]
        : []
    );
  const maxMistakeCount = Math.max(
    1,
    ...mistakeEntries.map(([, count]) => Number(count))
  );
  const accountLevelProgress = stats.xpForNextLevel
    ? Math.min(100, (stats.levelXp / stats.xpForNextLevel) * 100)
    : 0;

  const handleSaveName = async () => {
    if (savingName) return;
    setSavingName(true);
    try {
      const result = await updateLearnerDisplayName(uid, displayNameInput);
      updateUserProfile({
        uid,
        email: user?.email || auth.currentUser?.email || "",
        displayName: result.displayName,
      });
      setEditingName(false);
      if (!result.authProfileSynced) {
        Alert.alert(
          "Đã lưu tên",
          "Tên đã được lưu vào hồ sơ học tập, nhưng Firebase Auth chưa đồng bộ được. Vui lòng kiểm tra kết nối rồi thử lưu lại."
        );
      }
    } catch (error) {
      Alert.alert(
        "Chưa lưu được tên",
        error.message || "Kiểm tra kết nối rồi thử lại."
      );
    } finally {
      setSavingName(false);
    }
  };

  const handleReviewWeakness = (type, count) => {
    const example = mistakeProfile.examples?.[type]?.[0] || {};
    navigation.navigate("Quiz", {
      topic: "Ngữ pháp",
      level: currentLevel,
      questionMode: "weakness_review",
      weaknessType: type,
      mistakesContext: [{ ...example, type, count }],
      autoStart: true,
      retryAt: Date.now(),
    });
  };

  const handleLogout = () => {
    Alert.alert("Đăng xuất", "Bạn có chắc chắn muốn đăng xuất?", [
      { text: "Hủy", style: "cancel" },
      {
        text: "Đăng xuất",
        style: "destructive",
        onPress: async () => {
          try {
            await signOut(auth);
          } catch (error) {
            console.warn("Lỗi đăng xuất Firebase:", error);
          } finally {
            logout();
          }
        },
      },
    ]);
  };

  return (
    <ScreenContainer edges={["top"]}>
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 30 }}
        showsVerticalScrollIndicator={false}
      >
        <AppCard style={{ alignItems: "center", marginBottom: spacing.lg }}>
          <IconBadge icon="person-outline" tone="primary" size={66} iconSize={32} style={{ borderRadius: 33, marginBottom: 12 }} />
          {editingName ? (
            <View style={{ width: "100%", alignItems: "center" }}>
              <TextInput
                accessibilityLabel="Tên hiển thị"
                value={displayNameInput}
                onChangeText={setDisplayNameInput}
                maxLength={40}
                placeholder="Nhập tên hiển thị"
                placeholderTextColor={colors.textMuted}
                returnKeyType="done"
                onSubmitEditing={handleSaveName}
                style={{
                  width: "100%",
                  minHeight: 44,
                  borderWidth: 1,
                  borderColor: colors.border,
                  borderRadius: 12,
                  paddingHorizontal: 12,
                  color: colors.textPrimary,
                  textAlign: "center",
                  fontSize: 16,
                  fontWeight: "700",
                }}
              />
              <View style={{ flexDirection: "row", marginTop: spacing.sm }}>
                <TouchableOpacity
                  accessibilityRole="button"
                  onPress={() => {
                    setDisplayNameInput(displayName);
                    setEditingName(false);
                  }}
                  style={{ paddingHorizontal: 14, paddingVertical: 8 }}
                >
                  <Text style={{ color: colors.textSecondary, fontWeight: "600" }}>
                    Hủy
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityRole="button"
                  disabled={savingName}
                  onPress={handleSaveName}
                  style={{ paddingHorizontal: 14, paddingVertical: 8 }}
                >
                  <Text style={{ color: colors.primary, fontWeight: "700" }}>
                    {savingName ? "Đang lưu..." : "Lưu tên"}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Text className="text-xl font-bold text-slate-800">
                {displayName}
              </Text>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Chỉnh sửa tên hiển thị"
                onPress={() => setEditingName(true)}
                style={{ padding: 8, marginLeft: 2 }}
              >
                <Ionicons name="pencil-outline" size={17} color={colors.primary} />
              </TouchableOpacity>
            </View>
          )}
          <Text className="text-xs text-slate-400 mt-1">
            {user?.email || "hocvien@lingulearn.com"}
          </Text>
          <StatusBadge
            label={`Mục tiêu: ${targetLanguage} · CEFR ${currentLevel}`}
            icon="ribbon-outline"
            tone="primary"
            style={{ marginTop: 16 }}
          />

          <View
            style={{
              flexDirection: "row",
              alignSelf: "stretch",
              borderTopWidth: 1,
              borderTopColor: colors.border,
              marginTop: spacing.lg,
              paddingTop: spacing.md,
            }}
          >
            {[
              {
                label: "Tổng XP",
                value: Number(stats.totalXp || 0).toFixed(0),
                icon: "sparkles-outline",
                tone: "streak",
              },
              {
                label: "Chuỗi học",
                value: String(Number(stats.streakDays || 0)),
                icon: "flame-outline",
                tone: "streak",
              },
              {
                label: "Bài / phiên",
                value: String(Number(stats.completedCount || 0)),
                icon: "checkmark-done-outline",
                tone: "accent",
              },
            ].map((stat, index) => (
              <View
                key={stat.label}
                style={{
                  flex: 1,
                  alignItems: "center",
                  borderLeftWidth: index ? 1 : 0,
                  borderLeftColor: colors.border,
                  opacity: statsLoading ? 0.55 : 1,
                }}
              >
                <IconBadge
                  icon={stat.icon}
                  tone={stat.tone}
                  size={30}
                  iconSize={15}
                />
                <Text className="mt-1 text-lg font-extrabold text-slate-900">
                  {statsLoading ? "—" : stat.value}
                </Text>
                <Text className="text-[10px] font-semibold text-slate-500">
                  {stat.label}
                </Text>
              </View>
            ))}
          </View>
          <View
            style={{
              alignSelf: "stretch",
              marginTop: spacing.md,
              padding: spacing.md,
              borderRadius: 14,
              backgroundColor: colors.primaryLight,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Text style={{ flex: 1, color: colors.primaryDark, fontSize: 14, fontWeight: "800" }}>
                Level {stats.accountLevel || 1}
              </Text>
              <Text style={{ color: colors.primary, fontSize: 11, fontWeight: "700" }}>
                {statsLoading
                  ? "Đang tải..."
                  : `${stats.levelXp || 0} / ${stats.xpForNextLevel || 100} XP`}
              </Text>
            </View>
            <View
              style={{
                height: 7,
                overflow: "hidden",
                borderRadius: 999,
                backgroundColor: colors.surface,
                marginTop: spacing.sm,
              }}
            >
              <View
                style={{
                  width: `${statsLoading ? 0 : accountLevelProgress}%`,
                  height: "100%",
                  borderRadius: 999,
                  backgroundColor: colors.primary,
                }}
              />
            </View>
            <Text style={{ color: colors.textSecondary, fontSize: 10, marginTop: spacing.xs }}>
              Tổng XP trọn đời: {Number(stats.totalXp || 0).toFixed(0)} XP
            </Text>
          </View>
          {statsError ? (
            <TouchableOpacity
              onPress={() => setStatsRetry((value) => value + 1)}
              style={{ marginTop: spacing.sm }}
            >
              <Text style={{ color: colors.warning, fontSize: 11 }}>
                {statsError} Chạm để thử lại.
              </Text>
            </TouchableOpacity>
          ) : null}
        </AppCard>

        <SectionHeader title="Trình độ mục tiêu" />
        <AppCard style={{ marginBottom: spacing.lg }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            {CEFR_LEVELS.map((level) => {
            const isSelected = currentLevel === level.id;
            return (
              <TouchableOpacity
                key={level.id}
                onPress={() => handleSelectLevel(level.id)}
                disabled={savingLevel}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected, disabled: savingLevel }}
                style={{
                  flex: 1,
                  minHeight: 44,
                  alignItems: "center",
                  justifyContent: "center",
                  marginHorizontal: 2,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: isSelected ? colors.primary : colors.border,
                  backgroundColor: isSelected ? colors.primaryLight : colors.surfaceAlt,
                }}
              >
                <Text
                  style={{
                    color: isSelected ? colors.primary : colors.textSecondary,
                    fontSize: 13,
                    fontWeight: "800",
                  }}
                >
                  {level.id}
                </Text>
                {isSelected ? (
                  <Ionicons name="checkmark-circle" size={14} color={colors.primary} />
                ) : null}
              </TouchableOpacity>
            );
            })}
          </View>
          <Text className="mt-3 text-xs leading-5 text-slate-500">
            {CEFR_LEVELS.find((level) => level.id === currentLevel)?.label || currentLevel}
            {" · "}
            {CEFR_LEVELS.find((level) => level.id === currentLevel)?.description}
          </Text>
          {savingLevel ? (
            <Text className="px-3 pb-2 text-xs text-blue-600">
              Đang đồng bộ cấp độ...
            </Text>
          ) : null}
        </AppCard>

        <AppCard style={{ marginBottom: spacing.lg }}>
          <Text className="text-base font-bold text-slate-800">
            Hồ sơ năng lực
          </Text>
          <Text className="text-xs text-slate-500 mt-1 mb-3">
            Những nhóm lỗi AI ghi nhận từ Gia sư và bài kiểm tra.
          </Text>
          {profileLoading ? (
            <View className="py-2">
              <View className="mb-3 h-3 w-2/3 rounded-full bg-slate-200" />
              <View className="h-3 w-1/2 rounded-full bg-slate-100" />
            </View>
          ) : profileError ? (
            <View>
              <Text className="text-sm text-amber-700">{profileError}</Text>
              <TouchableOpacity
                onPress={() => setProfileRetry((value) => value + 1)}
                className="mt-3 self-start rounded-xl bg-amber-50 px-3 py-2"
              >
                <Text className="text-xs font-bold text-amber-800">Thử tải lại</Text>
              </TouchableOpacity>
            </View>
          ) : mistakeEntries.length ? (
            mistakeEntries.map(([type, count]) => {
              const progressWidth = `${Math.max(
                8,
                (Number(count) / maxMistakeCount) * 100
              )}%`;
              return (
                <View
                  key={type}
                  style={{
                    borderTopWidth: 1,
                    borderTopColor: colors.border,
                    paddingVertical: spacing.sm,
                  }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center" }}>
                    <Text className="flex-1 text-sm font-semibold text-slate-700">
                      {MISTAKE_TYPE_LABELS[type] || type}
                    </Text>
                    <Text className="mr-3 text-xs font-bold text-amber-700">
                      {count} lần
                    </Text>
                    <TouchableOpacity
                      accessibilityRole="button"
                      onPress={() => handleReviewWeakness(type, count)}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        paddingVertical: 5,
                        paddingHorizontal: 8,
                        borderRadius: 10,
                        backgroundColor: colors.primaryLight,
                      }}
                    >
                      <Ionicons name="refresh-outline" size={13} color={colors.primary} />
                      <Text style={{ color: colors.primary, fontSize: 11, fontWeight: "700", marginLeft: 3 }}>
                        Ôn tập
                      </Text>
                    </TouchableOpacity>
                  </View>
                  <View
                    style={{
                      height: 5,
                      overflow: "hidden",
                      backgroundColor: colors.surfaceAlt,
                      borderRadius: 999,
                      marginTop: spacing.sm,
                    }}
                  >
                    <View
                      style={{
                        width: progressWidth,
                        height: "100%",
                        backgroundColor: colors.accent,
                        borderRadius: 999,
                      }}
                    />
                  </View>
                </View>
              );
            })
          ) : (
            <View>
              <Text className="text-sm leading-5 text-slate-500">
                Chưa có lỗi cần lưu ý. Hãy bắt đầu kiểm tra hoặc luyện hội thoại để xây dựng hồ sơ năng lực.
              </Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: spacing.md }}>
                <AppButton
                  title="Bắt đầu kiểm tra"
                  icon="reader-outline"
                  onPress={() => navigation.navigate("Quiz")}
                  style={{ marginRight: spacing.sm, marginBottom: spacing.sm }}
                />
                <AppButton
                  title="Gia sư AI"
                  icon="chatbubbles-outline"
                  variant="secondary"
                  onPress={() => navigation.navigate("Tutor")}
                  style={{ marginBottom: spacing.sm }}
                />
              </View>
            </View>
          )}
        </AppCard>

        <SectionHeader title="Tiện ích & Tài khoản" />
        <AppCard style={{ marginBottom: spacing.lg }}>
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => navigation.navigate("Home")}
            style={{ flexDirection: "row", alignItems: "center" }}
          >
            <IconBadge icon="time-outline" tone="primary" size={40} iconSize={20} />
            <View style={{ flex: 1, marginLeft: spacing.md }}>
              <Text className="text-sm font-bold text-slate-800">
                Lịch sử bài kiểm tra
              </Text>
              <Text className="mt-0.5 text-xs leading-5 text-slate-500">
                Xem bài gần đây và mở lời giải chi tiết
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={19} color={colors.textMuted} />
          </TouchableOpacity>
          <View
            style={{
              flexDirection: "row",
              alignItems: "flex-start",
              marginTop: spacing.md,
              paddingTop: spacing.md,
              borderTopWidth: 1,
              borderTopColor: colors.border,
            }}
          >
            <IconBadge icon="flag-outline" tone="accent" size={36} iconSize={18} />
            <View style={{ flex: 1, marginLeft: spacing.md }}>
              <Text className="text-sm font-bold text-slate-800">
                Mục tiêu gợi ý
              </Text>
              <Text className="mt-0.5 text-xs leading-5 text-slate-500">
                Hoàn thành một bài kiểm tra hoặc một phiên Gia sư AI mỗi ngày để duy trì nhịp học.
              </Text>
            </View>
          </View>
        </AppCard>

        <AppButton
          title="Đăng xuất tài khoản"
          icon="log-out-outline"
          variant="danger"
          onPress={handleLogout}
        />
      </ScrollView>
    </ScreenContainer>
  );
};

export default ProfileScreen;
