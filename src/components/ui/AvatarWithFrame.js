import React from "react";
import { Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { AVATAR_OPTIONS, FRAME_OPTIONS } from "../../services/progressService";
import { colors } from "../../theme/tokens";

export const AvatarWithFrame = ({
  avatarId = "initial",
  frameId = "default",
  displayName = "H",
  size = 52,
  showBadge = true,
  style,
}) => {
  const avatar =
    AVATAR_OPTIONS.find((item) => item.id === avatarId) || AVATAR_OPTIONS[0];
  const frame =
    FRAME_OPTIONS.find((item) => item.id === frameId) || FRAME_OPTIONS[0];
  const initial =
    String(displayName || "H").trim().charAt(0).toUpperCase() || "H";
  const badgeSize = Math.max(15, Math.round(size * 0.34));

  return (
    <View style={[{ width: size, height: size, position: "relative" }, style]}>
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: size >= 60 ? 3 : 2,
          borderColor: frame.borderColor,
          backgroundColor: frame.bgColor,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {avatar.icon ? (
          <Ionicons
            name={avatar.icon}
            size={Math.round(size * 0.44)}
            color={colors.primary}
          />
        ) : (
          <Text
            style={{
              fontSize: Math.round(size * 0.38),
              fontWeight: "800",
              color: colors.primary,
            }}
          >
            {initial}
          </Text>
        )}
      </View>
      {showBadge && frame.badgeIcon ? (
        <View
          style={{
            position: "absolute",
            top: -2,
            right: -2,
            width: badgeSize,
            height: badgeSize,
            borderRadius: badgeSize / 2,
            backgroundColor: frame.badgeColor,
            borderWidth: 1.5,
            borderColor: colors.surface,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Ionicons
            name={frame.badgeIcon}
            size={Math.max(8, Math.round(badgeSize * 0.52))}
            color={colors.surface}
          />
        </View>
      ) : null}
    </View>
  );
};

export default AvatarWithFrame;
