import React, { useEffect, useRef, useState } from "react";
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import { signOut } from "firebase/auth";
import { auth, database } from "../services/firebaseConfig";
import { onValue, ref } from "firebase/database";
import {
  updateLearnerAvatar,
  updateLearnerDisplayName,
} from "../services/authService";
import { useAuthStore } from "../store/useAuthStore";
import { CEFR_LEVELS } from "../constants";
import {
  MISTAKE_TYPE_LABELS,
  saveLearnerCefrLevel,
  subscribeToLearnerMistakeProfile,
} from "../services/learnerProfileService";
import {
  AVATAR_OPTIONS,
  FRAME_OPTIONS,
  getCurrentISOWeekKey,
  getOrCreateWeeklyReport,
  isCustomizationUnlocked,
  subscribeToLearningStats,
  subscribeToRecentExercises,
  subscribeToUserProgress,
} from "../services/progressService";
import { Ionicons } from "@expo/vector-icons";
import {
  AppButton,
  AppCard,
  IconBadge,
  ScreenContainer,
  SectionHeader,
  StatusBadge,
} from "../components/ui";
import { AvatarWithFrame } from "../components/ui/AvatarWithFrame";
import { generateWeeklyProgressReport } from "../services/aiService";
import { colors, spacing } from "../theme/tokens";

const WEEKDAY_SHORT = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];

const getAccountTitle = (accountLevel = 1) => {
  const level = Number(accountLevel) || 1;
  if (level >= 9) return "Bậc thầy ngôn ngữ";
  if (level >= 6) return "Chinh phục ngữ pháp";
  if (level >= 4) return "Chiến binh ngôn ngữ";
  if (level >= 2) return "Người học bền bỉ";
  return "Người mới khởi hành";
};

const toLocalDateKey = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const getMistakeSeverity = (count) => {
  if (count >= 5) {
    return { label: "Cần ưu tiên", color: colors.danger, bg: "#FEF2F2" };
  }
  if (count >= 3) {
    return { label: "Cần chú ý", color: colors.warning, bg: colors.streakLight };
  }
  return { label: "Đang cải thiện", color: colors.accent, bg: colors.accentLight };
};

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
  const savingLevelRef = useRef(false);
  const savingAvatarRef = useRef(false);
  const weeklyReportRequestRef = useRef(false);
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
    achievements: {},
  });
  const [avatarId, setAvatarId] = useState(user?.avatarId || "initial");
  const [frameId, setFrameId] = useState(user?.frameId || "default");
  const [avatarModalVisible, setAvatarModalVisible] = useState(false);
  const [draftAvatarId, setDraftAvatarId] = useState(user?.avatarId || "initial");
  const [draftFrameId, setDraftFrameId] = useState(user?.frameId || "default");
  const [savingAvatar, setSavingAvatar] = useState(false);
  const [statsLoading, setStatsLoading] = useState(true);
  const [statsError, setStatsError] = useState("");
  const [statsRetry, setStatsRetry] = useState(0);
  const [mistakeProfile, setMistakeProfile] = useState({
    counts: {},
    examples: {},
  });
  const [userProgress, setUserProgress] = useState({
    lastActive: null,
    streakDays: 0,
  });
  const [recentExercises, setRecentExercises] = useState([]);
  const [tutorTimestamps, setTutorTimestamps] = useState([]);
  const [weeklyReport, setWeeklyReport] = useState(null);
  const [weeklyReportWeekKey, setWeeklyReportWeekKey] = useState("");
  const [weeklyReportLoading, setWeeklyReportLoading] = useState(false);
  const [weeklyReportError, setWeeklyReportError] = useState("");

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
        console.warn("Không thể tải thống kê học tập:", error);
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
        console.warn("Không thể tải hồ sơ lỗi học tập:", error);
        setProfileError("Không thể tải hồ sơ. Kiểm tra mạng rồi thử lại.");
        setProfileLoading(false);
      }
    );
  }, [uid, profileRetry]);

  useEffect(() => {
    const unsubProgress = subscribeToUserProgress(uid, (data) => {
      setUserProgress({
        lastActive: data?.lastActive || null,
        streakDays: Number(data?.streakDays) || 0,
        weeklyXp: Number(data?.weeklyXp) || 0,
        cefrLevel: data?.cefrLevel || currentLevel,
      });
    });
    const unsubExercises = subscribeToRecentExercises(uid, (items) => {
      setRecentExercises(Array.isArray(items) ? items : []);
    });

    let unsubTutor = null;
    if (uid && uid !== "guest_user") {
      unsubTutor = onValue(
        ref(database, `tutorSessions/${uid}`),
        (snapshot) => {
          const sessions = snapshot.val() || {};
          const timestamps = Object.values(sessions)
            .map((s) => s?.completedAt || s?.updatedAt || s?.createdAt)
            .filter(Boolean);
          setTutorTimestamps(timestamps);
        },
        (error) =>
          console.warn("Không thể tải lịch sử gia sư trong hồ sơ:", error)
      );
    } else {
      setTutorTimestamps([]);
    }

    return () => {
      if (typeof unsubProgress === "function") unsubProgress();
      if (typeof unsubExercises === "function") unsubExercises();
      if (typeof unsubTutor === "function") unsubTutor();
    };
  }, [uid, statsRetry]);

  useEffect(() => {
    if (!uid || uid === "guest_user") return undefined;
    return onValue(
      ref(database, `users/${uid}`),
      (snapshot) => {
        const data = snapshot.val() || {};
        if (data.avatarId) setAvatarId(data.avatarId);
        if (data.frameId) setFrameId(data.frameId);
      },
      (error) => console.warn("Không thể tải avatar trong hồ sơ:", error)
    );
  }, [uid]);

  const handleSelectLevel = async (levelId) => {
    if (savingLevelRef.current || levelId === currentLevel) return;
    savingLevelRef.current = true;
    const previousLevel = currentLevel;
    setCurrentLevel(levelId);
    setSavingLevel(true);
    try {
      await saveLearnerCefrLevel(uid, levelId);
    } catch (error) {
      console.warn("Không thể lưu cấp độ CEFR:", error);
      setCurrentLevel(previousLevel);
      Alert.alert(
        "Chưa lưu được cấp độ",
        error.message || "Kiểm tra kết nối và quyền truy cập Firebase rồi thử lại."
      );
    } finally {
      savingLevelRef.current = false;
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
  const totalMistakeCount = mistakeEntries.reduce(
    (sum, [, count]) => sum + Number(count),
    0
  );
  const handleWeeklyReport = async () => {
    if (
      weeklyReportRequestRef.current ||
      weeklyReportLoading ||
      weeklyReportWeekKey === getCurrentISOWeekKey()
    ) {
      return;
    }
    if (!uid || uid === "guest_user") {
      setWeeklyReportError("Đăng nhập để tạo và lưu báo cáo tuần.");
      return;
    }

    weeklyReportRequestRef.current = true;
    setWeeklyReportLoading(true);
    setWeeklyReportError("");
    const reportData = {
      weeklyXp: Number(userProgress.weeklyXp) || 0,
      streak: Number(stats.streakDays || userProgress.streakDays) || 0,
      cefrLevel: currentLevel || userProgress.cefrLevel || "A1",
      weakTopics: mistakeEntries.map(([type, count]) => ({
        type: MISTAKE_TYPE_LABELS[type] || type,
        count: Number(count),
      })),
    };
    const weekKey = getCurrentISOWeekKey();
    try {
      const report = await getOrCreateWeeklyReport(
        uid,
        weekKey,
        reportData,
        generateWeeklyProgressReport
      );
      setWeeklyReport(report);
      setWeeklyReportWeekKey(weekKey);
    } catch (error) {
      setWeeklyReportError(error.message || "Chưa tạo được báo cáo tuần.");
    } finally {
      weeklyReportRequestRef.current = false;
      setWeeklyReportLoading(false);
    }
  };
  const accountLevelProgress = stats.xpForNextLevel
    ? Math.min(100, (stats.levelXp / stats.xpForNextLevel) * 100)
    : 0;
  const accountTitle = getAccountTitle(stats.accountLevel || 1);

  const activeDateKeys = new Set();
  recentExercises.forEach((item) => {
    const key = toLocalDateKey(item?.timestamp);
    if (key) activeDateKeys.add(key);
  });
  tutorTimestamps.forEach((ts) => {
    const key = toLocalDateKey(ts);
    if (key) activeDateKeys.add(key);
  });
  const streakAnchor = userProgress.lastActive;
  const streakCount = Math.max(
    Number(userProgress.streakDays) || 0,
    Number(stats.streakDays) || 0
  );
  if (streakAnchor) {
    const streakSpan = Math.min(7, Math.max(1, streakCount));
    const anchorDate = new Date(streakAnchor);
    if (!Number.isNaN(anchorDate.getTime())) {
      for (let offset = 0; offset < streakSpan; offset += 1) {
        const day = new Date(
          anchorDate.getFullYear(),
          anchorDate.getMonth(),
          anchorDate.getDate() - offset
        );
        const key = toLocalDateKey(day);
        if (key) activeDateKeys.add(key);
      }
    }
  }
  const todayDate = new Date();
  const last7Days = Array.from({ length: 7 }, (_, index) => {
    const day = new Date(
      todayDate.getFullYear(),
      todayDate.getMonth(),
      todayDate.getDate() - (6 - index)
    );
    const key = toLocalDateKey(day);
    return {
      key,
      label: WEEKDAY_SHORT[day.getDay()],
      dayNum: day.getDate(),
      active: activeDateKeys.has(key),
      isToday: index === 6,
    };
  });
  const activeLast7Count = last7Days.filter((item) => item.active).length;

  const badges = [
    {
      id: "xp_100",
      title: "Khởi động 100 XP",
      desc: "Đạt 100 XP tích lũy",
      icon: "sparkles-outline",
      tone: "streak",
      unlocked: Number(stats.totalXp || 0) >= 100,
    },
    {
      id: "xp_500",
      title: "Chạm mốc 500 XP",
      desc: "Đạt 500 XP tích lũy",
      icon: "trophy-outline",
      tone: "primary",
      unlocked: Number(stats.totalXp || 0) >= 500,
    },
    {
      id: "streak_3",
      title: "Chuỗi 3 ngày",
      desc: "Học 3 ngày liên tiếp",
      icon: "flame-outline",
      tone: "streak",
      unlocked: Number(stats.streakDays || 0) >= 3,
    },
    {
      id: "streak_7",
      title: "Tuần lễ vàng",
      desc: "Học 7 ngày liên tiếp",
      icon: "ribbon-outline",
      tone: "accent",
      unlocked: Number(stats.streakDays || 0) >= 7,
    },
    {
      id: "done_1",
      title: "Bước đầu tiên",
      desc: "Xong 1 bài / phiên",
      icon: "checkmark-circle-outline",
      tone: "success",
      unlocked: Number(stats.completedCount || 0) >= 1,
    },
    {
      id: "done_5",
      title: "Chăm chỉ luyện tập",
      desc: "Xong 5 bài / phiên",
      icon: "medal-outline",
      tone: "primary",
      unlocked: Number(stats.completedCount || 0) >= 5,
    },
  ];
  const unlockedBadgesCount = badges.filter((badge) => badge.unlocked).length;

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
    const examples = Array.isArray(mistakeProfile.examples?.[type])
      ? mistakeProfile.examples[type].slice(0, 3)
      : [];
    const mistakesContext = (examples.length ? examples : [{}]).map((example) => ({
      ...example,
      type,
      count,
    }));
    navigation.navigate("Quiz", {
      topic: type === "vocabulary" ? "Từ vựng" : "Ngữ pháp",
      level: currentLevel,
      questionMode: "weakness_review",
      weaknessType: type,
      mistakesContext,
      autoStart: true,
      retryAt: Date.now(),
    });
  };

  const avatarInitial =
    String(displayName || "L").trim().charAt(0).toUpperCase() || "L";

  const openAvatarModal = () => {
    setDraftAvatarId(avatarId);
    setDraftFrameId(frameId);
    setAvatarModalVisible(true);
  };

  const handleSaveAvatar = async () => {
    if (savingAvatarRef.current) return;
    const nextAvatar = AVATAR_OPTIONS.find((item) => item.id === draftAvatarId);
    const nextFrame = FRAME_OPTIONS.find((item) => item.id === draftFrameId);
    if (
      !nextAvatar ||
      !nextFrame ||
      !isCustomizationUnlocked(nextAvatar, stats) ||
      !isCustomizationUnlocked(nextFrame, stats)
    ) {
      Alert.alert("Chưa mở khóa", "Bạn chưa đủ điều kiện chọn avatar hoặc khung viền này.");
      return;
    }
    savingAvatarRef.current = true;
    setSavingAvatar(true);
    try {
      const saved = await updateLearnerAvatar(uid, {
        avatarId: draftAvatarId,
        frameId: draftFrameId,
      });
      setAvatarId(saved.avatarId);
      setFrameId(saved.frameId);
      updateUserProfile({ avatarId: saved.avatarId, frameId: saved.frameId });
      setAvatarModalVisible(false);
    } catch (error) {
      Alert.alert(
        "Chưa lưu được avatar",
        error.message || "Kiểm tra kết nối rồi thử lại."
      );
    } finally {
      savingAvatarRef.current = false;
      setSavingAvatar(false);
    }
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
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Tùy chỉnh avatar và khung viền"
            activeOpacity={0.82}
            onPress={openAvatarModal}
            style={{ position: "relative", marginBottom: 12 }}
          >
            <AvatarWithFrame
              avatarId={avatarId}
              frameId={frameId}
              displayName={displayName}
              size={72}
            />
            <View
              style={{
                position: "absolute",
                bottom: -2,
                right: -2,
                width: 22,
                height: 22,
                borderRadius: 11,
                backgroundColor: colors.surface,
                borderWidth: 1,
                borderColor: colors.border,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Ionicons name="color-palette-outline" size={12} color={colors.primary} />
            </View>
          </TouchableOpacity>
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
              paddingTop: spacing.md,
              borderTopWidth: 1,
              borderTopColor: colors.border,
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: spacing.sm,
              }}
            >
              <Text style={{ color: colors.textSecondary, fontSize: 11, fontWeight: "700" }}>
                Hoạt động 7 ngày gần nhất
              </Text>
              <Text style={{ color: colors.accent, fontSize: 11, fontWeight: "700" }}>
                {activeLast7Count}/7 ngày
              </Text>
            </View>
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              {last7Days.map((day) => (
                <View key={day.key} style={{ alignItems: "center", flex: 1 }}>
                  <View
                    style={{
                      width: 30,
                      height: 30,
                      borderRadius: 15,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: day.active
                        ? colors.accentLight
                        : colors.surfaceAlt,
                      borderWidth: day.isToday ? 1.5 : 1,
                      borderColor: day.active
                        ? colors.accent
                        : day.isToday
                          ? colors.primary
                          : colors.border,
                    }}
                  >
                    {day.active ? (
                      <Ionicons name="checkmark" size={14} color={colors.accent} />
                    ) : (
                      <Text
                        style={{
                          fontSize: 10,
                          fontWeight: "700",
                          color: day.isToday ? colors.primary : colors.textMuted,
                        }}
                      >
                        {day.dayNum}
                      </Text>
                    )}
                  </View>
                  <Text
                    style={{
                      marginTop: 4,
                      fontSize: 10,
                      fontWeight: day.isToday ? "700" : "500",
                      color: day.isToday ? colors.primary : colors.textMuted,
                    }}
                  >
                    {day.label}
                  </Text>
                </View>
              ))}
            </View>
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
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <View style={{ flex: 1, marginRight: spacing.sm }}>
                <Text style={{ color: colors.primaryDark, fontSize: 14, fontWeight: "800" }}>
                  Level {stats.accountLevel || 1} · {accountTitle}
                </Text>
              </View>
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

        <SectionHeader
          title="Huy hiệu"
          actionLabel={`${unlockedBadgesCount}/${badges.length} đã mở`}
        />
        <AppCard style={{ marginBottom: spacing.lg }}>
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              justifyContent: "space-between",
            }}
          >
            {badges.map((badge) => (
              <View
                key={badge.id}
                style={{
                  width: "48.5%",
                  flexDirection: "row",
                  alignItems: "center",
                  padding: spacing.sm,
                  marginBottom: spacing.sm,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: badge.unlocked ? colors.primaryLight : colors.border,
                  backgroundColor: badge.unlocked ? colors.surface : colors.surfaceAlt,
                  opacity: badge.unlocked ? 1 : 0.65,
                }}
              >
                <IconBadge
                  icon={badge.unlocked ? badge.icon : "lock-closed-outline"}
                  tone={badge.unlocked ? badge.tone : "neutral"}
                  size={34}
                  iconSize={16}
                />
                <View style={{ flex: 1, marginLeft: spacing.sm }}>
                  <Text
                    numberOfLines={1}
                    style={{
                      fontSize: 12,
                      fontWeight: "700",
                      color: badge.unlocked ? colors.textPrimary : colors.textSecondary,
                    }}
                  >
                    {badge.title}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={{
                      fontSize: 10,
                      color: colors.textMuted,
                      marginTop: 1,
                    }}
                  >
                    {badge.desc}
                  </Text>
                </View>
              </View>
            ))}
          </View>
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
            <>
              <View
                style={{
                  flexDirection: "row",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  rowGap: 4,
                  columnGap: spacing.sm,
                  marginBottom: spacing.sm,
                  paddingHorizontal: spacing.sm,
                  paddingVertical: 8,
                  borderRadius: 10,
                  backgroundColor: colors.surfaceAlt,
                }}
              >
                <Text style={{ fontSize: 11, fontWeight: "600", color: colors.textSecondary }}>
                  Đang theo dõi {mistakeEntries.length} nhóm lỗi
                </Text>
                <Text style={{ fontSize: 11, fontWeight: "700", color: colors.primary }}>
                  Tổng {totalMistakeCount} lượt · Chọn Ôn tập để luyện ngay
                </Text>
              </View>
              {mistakeEntries.map(([type, count]) => {
                const progressWidth = `${Math.max(
                  8,
                  (Number(count) / maxMistakeCount) * 100
                )}%`;
                const severity = getMistakeSeverity(Number(count));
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
                      <View style={{ flex: 1, marginRight: spacing.sm }}>
                        <Text className="text-sm font-semibold text-slate-700">
                          {MISTAKE_TYPE_LABELS[type] || type}
                        </Text>
                        <View style={{ flexDirection: "row", alignItems: "center", marginTop: 3 }}>
                          <View
                            style={{
                              paddingHorizontal: 7,
                              paddingVertical: 2,
                              borderRadius: 999,
                              backgroundColor: severity.bg,
                            }}
                          >
                            <Text style={{ color: severity.color, fontSize: 10, fontWeight: "700" }}>
                              {severity.label}
                            </Text>
                          </View>
                          <Text className="ml-2 text-xs font-bold text-slate-500">
                            {count} lần
                          </Text>
                        </View>
                      </View>
                      <TouchableOpacity
                        accessibilityRole="button"
                        onPress={() => handleReviewWeakness(type, count)}
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          paddingVertical: 6,
                          paddingHorizontal: 10,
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
                          backgroundColor: severity.color,
                          borderRadius: 999,
                        }}
                      />
                    </View>
                  </View>
                );
              })}
            </>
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

        <SectionHeader title="Báo cáo tiến độ tuần" />
        <AppCard style={{ marginBottom: spacing.lg }}>
          {weeklyReport && weeklyReportWeekKey === getCurrentISOWeekKey() ? (
            <View>
              <Text className="text-sm leading-5 text-slate-700">
                {weeklyReport.summary}
              </Text>
              {weeklyReport.strengths?.length ? (
                <View className="mt-3">
                  <Text className="text-xs font-bold text-emerald-700">
                    Điểm mạnh
                  </Text>
                  {weeklyReport.strengths.map((item, index) => (
                    <Text key={`strength-${index}`} className="mt-1 text-xs text-slate-600">
                      • {item}
                    </Text>
                  ))}
                </View>
              ) : null}
              {weeklyReport.focusSuggestions?.length ? (
                <View className="mt-3">
                  <Text className="text-xs font-bold text-indigo-700">
                    Tuần tới
                  </Text>
                  {weeklyReport.focusSuggestions.map((item, index) => (
                    <Text key={`focus-${index}`} className="mt-1 text-xs text-slate-600">
                      • {item}
                    </Text>
                  ))}
                </View>
              ) : null}
              {weeklyReport.nextWeekGoal ? (
                <Text className="mt-3 text-xs font-semibold text-slate-700">
                  Mục tiêu: {weeklyReport.nextWeekGoal}
                </Text>
              ) : null}
            </View>
          ) : (
            <>
              <Text className="mb-3 text-xs leading-5 text-slate-500">
                AI tổng hợp XP tuần, chuỗi học, CEFR và các nhóm lỗi cần chú ý.
              </Text>
              <AppButton
                title="Tạo báo cáo AI"
                icon="sparkles-outline"
                onPress={handleWeeklyReport}
                loading={weeklyReportLoading}
                disabled={statsLoading || profileLoading || !uid || uid === "guest_user"}
              />
            </>
          )}
          {weeklyReportError ? (
            <Text className="mt-2 text-xs leading-5 text-amber-700">
              {weeklyReportError}
            </Text>
          ) : null}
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

      <Modal
        visible={avatarModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setAvatarModalVisible(false)}
      >
        <Pressable
          onPress={() => setAvatarModalVisible(false)}
          style={{
            flex: 1,
            backgroundColor: "rgba(15, 23, 42, 0.45)",
            justifyContent: "flex-end",
          }}
        >
          <Pressable
            onPress={() => {}}
            style={{
              backgroundColor: colors.surface,
              borderTopLeftRadius: 24,
              borderTopRightRadius: 24,
              padding: 20,
              paddingBottom: Math.max(insets.bottom, 16) + 12,
              maxHeight: "82%",
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: spacing.md,
              }}
            >
              <Text className="text-base font-bold text-slate-800">
                Avatar & Khung viền
              </Text>
              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => setAvatarModalVisible(false)}
                style={{ padding: 4 }}
              >
                <Ionicons name="close" size={22} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              <Text className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                Chọn Avatar
              </Text>
              <View
                style={{
                  flexDirection: "row",
                  flexWrap: "wrap",
                  justifyContent: "space-between",
                  marginBottom: spacing.md,
                }}
              >
                {AVATAR_OPTIONS.map((item) => {
                  const unlocked = isCustomizationUnlocked(item, stats);
                  const active = draftAvatarId === item.id;
                  return (
                    <TouchableOpacity
                      key={item.id}
                      disabled={!unlocked || savingAvatar}
                      activeOpacity={0.8}
                      onPress={() => setDraftAvatarId(item.id)}
                      style={{
                        width: "31.5%",
                        alignItems: "center",
                        paddingVertical: 10,
                        paddingHorizontal: 6,
                        marginBottom: spacing.sm,
                        borderRadius: 14,
                        borderWidth: active ? 2 : 1,
                        borderColor: active ? colors.primary : colors.border,
                        backgroundColor: active
                          ? colors.primaryLight
                          : unlocked
                            ? colors.surface
                            : colors.surfaceAlt,
                        opacity: unlocked ? 1 : 0.6,
                      }}
                    >
                      <View
                        style={{
                          width: 40,
                          height: 40,
                          borderRadius: 20,
                          backgroundColor: colors.surfaceAlt,
                          alignItems: "center",
                          justifyContent: "center",
                          marginBottom: 4,
                        }}
                      >
                        {!unlocked ? (
                          <Ionicons name="lock-closed" size={18} color={colors.textMuted} />
                        ) : item.icon ? (
                          <Ionicons name={item.icon} size={20} color={colors.primary} />
                        ) : (
                          <Text style={{ fontSize: 16, fontWeight: "800", color: colors.primary }}>
                            {avatarInitial}
                          </Text>
                        )}
                      </View>
                      <Text
                        numberOfLines={1}
                        className="text-xs font-semibold text-slate-700"
                      >
                        {item.label}
                      </Text>
                      <Text
                        numberOfLines={1}
                        className="text-[10px] text-slate-400 mt-0.5"
                      >
                        {unlocked ? "Đã mở" : item.unlockLabel}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                Chọn Khung viền
              </Text>
              <View
                style={{
                  flexDirection: "row",
                  flexWrap: "wrap",
                  justifyContent: "space-between",
                  marginBottom: spacing.lg,
                }}
              >
                {FRAME_OPTIONS.map((item) => {
                  const unlocked = isCustomizationUnlocked(item, stats);
                  const active = draftFrameId === item.id;
                  return (
                    <TouchableOpacity
                      key={item.id}
                      disabled={!unlocked || savingAvatar}
                      activeOpacity={0.8}
                      onPress={() => setDraftFrameId(item.id)}
                      style={{
                        width: "48.5%",
                        flexDirection: "row",
                        alignItems: "center",
                        padding: 10,
                        marginBottom: spacing.sm,
                        borderRadius: 14,
                        borderWidth: active ? 2 : 1,
                        borderColor: active ? colors.primary : colors.border,
                        backgroundColor: active
                          ? colors.primaryLight
                          : unlocked
                            ? colors.surface
                            : colors.surfaceAlt,
                        opacity: unlocked ? 1 : 0.6,
                      }}
                    >
                      <View
                        style={{
                          width: 36,
                          height: 36,
                          borderRadius: 18,
                          borderWidth: 2.5,
                          borderColor: item.borderColor,
                          backgroundColor: item.bgColor,
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        {!unlocked ? (
                          <Ionicons name="lock-closed" size={14} color={colors.textMuted} />
                        ) : item.badgeIcon ? (
                          <Ionicons name={item.badgeIcon} size={15} color={item.badgeColor} />
                        ) : (
                          <View
                            style={{
                              width: 10,
                              height: 10,
                              borderRadius: 5,
                              backgroundColor: item.borderColor,
                            }}
                          />
                        )}
                      </View>
                      <View style={{ flex: 1, marginLeft: spacing.sm }}>
                        <Text
                          numberOfLines={1}
                          className="text-xs font-bold text-slate-700"
                        >
                          {item.label}
                        </Text>
                        <Text
                          numberOfLines={1}
                          className="text-[10px] text-slate-400 mt-0.5"
                        >
                          {unlocked ? "Đã mở" : item.unlockLabel}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <AppButton
                title="Lưu thay đổi"
                icon="checkmark"
                loading={savingAvatar}
                onPress={handleSaveAvatar}
              />
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </ScreenContainer>
  );
};

export default ProfileScreen;
