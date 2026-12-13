import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from "react-native";
import { useNavigation } from "@react-navigation/native";
import { signInAnonymously } from "firebase/auth";
import { auth } from "../services/firebaseConfig";
import { loginUser } from "../services/authService";
import { useAuthStore } from "../store/useAuthStore";
import { AppButton, AppCard, IconBadge, ScreenContainer } from "../components/ui";
import { colors, spacing } from "../theme/tokens";

export const LoginScreen = () => {
  const navigation = useNavigation();
  const setUser = useAuthStore((state) => state.setUser);

  // Quản lý trạng thái form bằng useState
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const handleLogin = async () => {
    // 1. Kiểm tra tính hợp lệ của dữ liệu đầu vào
    if (!email.trim() || !password) {
      Alert.alert("Thông báo", "Vui lòng nhập đầy đủ Email và Mật khẩu!");
      return;
    }

    setLoading(true);
    try {
      // 2. Gọi hàm loginUser từ authService để kết nối Firebase Auth
      const result = await loginUser(email, password);
      
      // 3. Cập nhật user vào Zustand store để tự động chuyển vào MainTabs
      if (setUser) {
        setUser(result.user || result);
      }

      Alert.alert("Thành công", `Chào mừng bạn quay trở lại, ${result.displayName || result.email}!`);
    } catch (error) {
      // Bắt lỗi và hiển thị thông báo tiếng Việt từ authService
      console.error("Lỗi đăng nhập:", error);
      Alert.alert("Đăng nhập thất bại", error.message || "Vui lòng kiểm tra lại thông tin đăng nhập.");
    } finally {
      setLoading(false);
    }
  };

  const handleGuestLogin = async () => {
    try {
      setLoading(true);
      // Thử đăng nhập ẩn danh bằng Firebase Auth nếu được bật
      const userCredential = await signInAnonymously(auth);
      const guestUser = userCredential.user;
      if (setUser) {
        setUser({
          uid: guestUser.uid,
          displayName: "Khách trải nghiệm",
          email: "guest@lingulearn.com",
          targetLanguage: "English",
          currentLevel: "A1",
          isAnonymous: true,
        });
      }
    } catch (error) {
      console.error("Không thể đăng nhập khách bằng Firebase:", error);
      Alert.alert(
        "Không thể vào chế độ khách",
        "Hãy bật Anonymous sign-in trong Firebase Authentication hoặc đăng nhập bằng email. Phiên khách cục bộ không thể đồng bộ dữ liệu."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScreenContainer style={{ backgroundColor: colors.surface }} edges={["top", "bottom"]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        className="flex-1"
      >
        <ScrollView
          contentContainerStyle={{ flexGrow: 1 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View className="flex-1 justify-center px-6 py-6">
            {/* Header & Logo */}
            <View className="items-center mb-8">
              <IconBadge icon="globe-outline" tone="primary" size={72} iconSize={34} style={{ marginBottom: 12 }} />
              <Text className="text-3xl font-extrabold text-slate-800 tracking-tight">
                LinguLearn
              </Text>
              <Text className="text-sm text-slate-400 mt-1 text-center font-medium">
                Chinh phục ngoại ngữ cùng gia sư AI thông minh
              </Text>
            </View>

            {/* Form Đăng nhập */}
            <AppCard style={{ width: "100%", marginBottom: spacing.lg }}>
              {/* Trường Email */}
              <View className="mb-4">
                <Text className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Địa chỉ Email
                </Text>
                <TextInput
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3.5 text-slate-800 text-base"
                  placeholder="name@example.com"
                  placeholderTextColor="#94a3b8"
                  value={email}
                  onChangeText={setEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </View>

              {/* Trường Mật khẩu */}
              <View className="mb-6">
                <Text className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Mật khẩu
                </Text>
                <TextInput
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3.5 text-slate-800 text-base"
                  placeholder="••••••••"
                  placeholderTextColor="#94a3b8"
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                  autoCapitalize="none"
                />
              </View>

              {/* Nút Đăng nhập */}
              <AppButton
                title={loading ? "Đang đăng nhập..." : "Đăng nhập"}
                icon={loading ? undefined : "log-in-outline"}
                onPress={handleLogin}
                loading={loading}
                style={{ width: "100%" }}
              />

              {/* Nút Trải nghiệm nhanh (Guest) để test toàn bộ giao diện */}
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={handleGuestLogin}
                className="w-full bg-slate-100 active:bg-slate-200 py-3.5 rounded-xl items-center justify-center mt-3"
              >
                <Text className="text-slate-600 font-semibold text-sm">
                  Trải nghiệm nhanh (Chế độ khách)
                </Text>
              </TouchableOpacity>
            </AppCard>

            {/* Footer chuyển sang màn hình Đăng ký */}
            <View className="flex-row justify-center items-center mt-2">
              <Text className="text-sm text-slate-500 font-medium">
                Chưa có tài khoản?{" "}
              </Text>
              <TouchableOpacity
                onPress={() => navigation.navigate("Register")}
                activeOpacity={0.7}
              >
                <Text className="text-sm font-bold text-blue-600">
                  Đăng ký ngay
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </ScreenContainer>
  );
};

export default LoginScreen;
