import React from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, shadows, spacing, typography } from "../../theme/tokens";

const toneStyles = {
  primary: { backgroundColor: colors.primaryLight, color: colors.primary },
  accent: { backgroundColor: colors.accentLight, color: colors.accent },
  streak: { backgroundColor: colors.streakLight, color: colors.warning },
  success: { backgroundColor: "#F0FDF4", color: colors.success },
  warning: { backgroundColor: colors.streakLight, color: colors.warning },
  danger: { backgroundColor: "#FEF2F2", color: colors.danger },
  neutral: { backgroundColor: colors.surfaceAlt, color: colors.textSecondary },
};

export const ScreenContainer = ({ children, style, edges = ["top"] }) => (
  <SafeAreaView edges={edges} style={[styles.screen, style]}>
    {children}
  </SafeAreaView>
);

export const AppHeader = ({
  title,
  subtitle,
  onBack,
  right,
  style,
}) => (
  <View style={[styles.header, style]}>
    {onBack ? (
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel="Quay lại"
        onPress={onBack}
        style={styles.backButton}
      >
        <Ionicons name="chevron-back" size={21} color={colors.textPrimary} />
      </TouchableOpacity>
    ) : null}
    <View style={styles.headerText}>
      <Text numberOfLines={1} style={styles.headerTitle}>{title}</Text>
      {subtitle ? (
        <Text numberOfLines={2} style={styles.headerSubtitle}>{subtitle}</Text>
      ) : null}
    </View>
    {right ? <View style={styles.headerRight}>{right}</View> : null}
  </View>
);

export const AppCard = ({ children, style, padded = true }) => (
  <View style={[styles.card, padded && styles.cardPadded, style]}>
    {children}
  </View>
);

export const AppButton = ({
  title,
  onPress,
  variant = "primary",
  icon,
  loading = false,
  disabled = false,
  style,
  textStyle,
}) => {
  const isPrimary = variant === "primary";
  const isDanger = variant === "danger";
  const bg = isPrimary ? colors.primary : isDanger ? colors.danger : colors.surface;
  const fg = isPrimary || isDanger ? colors.surface : colors.primary;
  return (
    <TouchableOpacity
      accessibilityRole="button"
      activeOpacity={0.82}
      onPress={onPress}
      disabled={disabled || loading}
      style={[
        styles.button,
        { backgroundColor: bg, borderColor: isPrimary || isDanger ? bg : colors.border },
        !isPrimary && !isDanger && styles.buttonSecondary,
        (disabled || loading) && styles.disabled,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={fg} />
      ) : (
        <>
          {icon ? <Ionicons name={icon} size={18} color={fg} /> : null}
          <Text style={[styles.buttonText, { color: fg }, textStyle]}>{title}</Text>
        </>
      )}
    </TouchableOpacity>
  );
};

export const StatusBadge = ({ label, tone = "neutral", icon, style }) => {
  const toneStyle = toneStyles[tone] || toneStyles.neutral;
  return (
    <View style={[styles.badge, { backgroundColor: toneStyle.backgroundColor }, style]}>
      {icon ? <Ionicons name={icon} size={13} color={toneStyle.color} /> : null}
      <Text style={[styles.badgeText, { color: toneStyle.color }]}>{label}</Text>
    </View>
  );
};

export const SectionHeader = ({ title, actionLabel, onAction, style }) => (
  <View style={[styles.sectionHeader, style]}>
    <Text style={styles.sectionTitle}>{title}</Text>
    {actionLabel ? (
      onAction ? (
        <TouchableOpacity onPress={onAction} accessibilityRole="button">
          <Text style={styles.sectionAction}>{actionLabel}</Text>
        </TouchableOpacity>
      ) : (
        <Text style={styles.sectionAction}>{actionLabel}</Text>
      )
    ) : null}
  </View>
);

export const StatTile = ({ label, value, suffix, icon, tone = "primary", style }) => {
  const toneStyle = toneStyles[tone] || toneStyles.primary;
  return (
    <View style={[styles.statTile, style]}>
      <View style={[styles.statIcon, { backgroundColor: toneStyle.backgroundColor }]}>
        <Ionicons name={icon} size={17} color={toneStyle.color} />
      </View>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>
        {value}
        {suffix ? <Text style={styles.statSuffix}> {suffix}</Text> : null}
      </Text>
    </View>
  );
};

export const EmptyStateView = ({
  icon = "leaf-outline",
  title,
  description,
  actionLabel,
  onAction,
  tone = "primary",
  style,
}) => {
  const toneStyle = toneStyles[tone] || toneStyles.primary;
  return (
    <View style={[styles.emptyState, style]}>
      <View style={[styles.emptyIcon, { backgroundColor: toneStyle.backgroundColor }]}>
        <Ionicons name={icon} size={26} color={toneStyle.color} />
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      {description ? <Text style={styles.emptyDescription}>{description}</Text> : null}
      {actionLabel && onAction ? (
        <AppButton
          title={actionLabel}
          onPress={onAction}
          variant="secondary"
          style={styles.emptyAction}
        />
      ) : null}
    </View>
  );
};

export const IconBadge = ({ icon, tone = "primary", size = 44, style, iconSize = 21 }) => {
  const toneStyle = toneStyles[tone] || toneStyles.primary;
  return (
    <View
      style={[
        styles.iconBadge,
        { width: size, height: size, borderRadius: Math.min(radius.lg, size / 2), backgroundColor: toneStyle.backgroundColor },
        style,
      ]}
    >
      <Ionicons name={icon} size={iconSize} color={toneStyle.color} />
    </View>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: {
    minHeight: 60,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  backButton: {
    width: 38,
    height: 38,
    marginRight: spacing.md,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
  },
  headerText: { flex: 1 },
  headerTitle: {
    color: colors.textPrimary,
    fontSize: typography.size.lg,
    fontWeight: "700",
  },
  headerSubtitle: {
    marginTop: 3,
    color: colors.textSecondary,
    fontSize: typography.size.xs,
    lineHeight: typography.lineHeight.compact,
  },
  headerRight: { marginLeft: spacing.md },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.xl,
    ...shadows.card,
  },
  cardPadded: { padding: spacing.lg },
  button: {
    minHeight: 46,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    gap: spacing.sm,
  },
  buttonSecondary: { backgroundColor: colors.surface },
  buttonText: { fontSize: typography.size.sm, fontWeight: "700" },
  disabled: { opacity: 0.55 },
  badge: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.full,
    gap: spacing.xs,
  },
  badgeText: { fontSize: typography.size.xs, fontWeight: "700" },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.md,
  },
  sectionTitle: {
    color: colors.textPrimary,
    fontSize: typography.size.md,
    fontWeight: "700",
  },
  sectionAction: {
    color: colors.primary,
    fontSize: typography.size.xs,
    fontWeight: "700",
  },
  statTile: {
    flex: 1,
    minHeight: 116,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  statIcon: {
    width: 30,
    height: 30,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.sm,
    marginBottom: spacing.sm,
  },
  statLabel: { color: colors.textMuted, fontSize: typography.size.xs, fontWeight: "600" },
  statValue: { marginTop: spacing.xs, color: colors.textPrimary, fontSize: typography.size.xl, fontWeight: "800" },
  statSuffix: { color: colors.textSecondary, fontSize: typography.size.xs, fontWeight: "600" },
  emptyState: { alignItems: "center", padding: spacing.xl },
  emptyIcon: {
    width: 54,
    height: 54,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.lg,
    marginBottom: spacing.md,
  },
  emptyTitle: { color: colors.textPrimary, fontSize: typography.size.md, fontWeight: "700", textAlign: "center" },
  emptyDescription: {
    marginTop: spacing.xs,
    color: colors.textSecondary,
    fontSize: typography.size.xs,
    lineHeight: typography.lineHeight.body,
    textAlign: "center",
  },
  emptyAction: { marginTop: spacing.lg },
  iconBadge: { alignItems: "center", justifyContent: "center" },
});
