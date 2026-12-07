import { useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Image,
  StyleSheet,
  View,
  type ImageResizeMode,
  type ImageStyle,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { figmaType } from "@picket/design-tokens";
import { AccessiblePressable as Pressable } from "@/core/ui/accessible-pressable";
import { PicketText as Text } from "@/core/ui/picket-text";
import { useAppTheme } from "@/features/settings/appearance-provider";

export type ReceiptImageProps = {
  uri: string | null | undefined;
  loading?: boolean;
  failed?: boolean;
  attempt?: number;
  resizeMode?: ImageResizeMode;
  resizeMethod?: "auto" | "resize" | "scale";
  style?: StyleProp<ViewStyle>;
  imageStyle?: StyleProp<ImageStyle>;
  accessible?: boolean;
  accessibilityLabel?: string;
  loadingLabel: string;
  errorLabel: string;
  retryLabel: string;
  onRetry?: () => void;
  onImageLoad?: () => void;
  onImageError?: () => void;
  indicatorColor?: string;
  textColor?: string;
  compact?: boolean;
  emptyFallback?: ReactNode;
};

/**
 * Shared receipt photo view built on react-native Image:
 * - keeps a loading indicator visible until onLoad completes
 * - renders an explicit "Thử lại" action on load or fetch failure
 * - supports Android resizeMethod="resize" to avoid texture/OOM failures
 */
export function ReceiptImage({
  uri,
  loading = false,
  failed = false,
  attempt = 0,
  resizeMode = "cover",
  resizeMethod = "resize",
  style,
  imageStyle,
  accessible,
  accessibilityLabel,
  loadingLabel,
  errorLabel,
  retryLabel,
  onRetry,
  onImageLoad,
  onImageError,
  indicatorColor,
  textColor,
  compact = false,
  emptyFallback = null,
}: ReceiptImageProps) {
  const { colors } = useAppTheme();
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);

  const currentKey = uri ? `${uri}::${attempt}` : null;
  const isLoaded = Boolean(currentKey && loadedKey === currentKey);
  const hasImageError = Boolean(currentKey && errorKey === currentKey);
  const isFailed = Boolean(failed || hasImageError);
  const isLoading = Boolean(!isFailed && (loading || (uri && !isLoaded)));

  return (
    <View style={[styles.container, style]}>
      {uri && !isFailed ? (
        <Image
          key={currentKey}
          accessible={accessible}
          accessibilityLabel={accessibilityLabel}
          source={{ uri }}
          resizeMode={resizeMode}
          resizeMethod={resizeMethod}
          style={[styles.image, imageStyle]}
          onLoad={() => {
            setLoadedKey(currentKey);
            onImageLoad?.();
          }}
          onError={() => {
            setErrorKey(currentKey);
            onImageError?.();
          }}
        />
      ) : null}

      {!uri && !isLoading && !isFailed ? emptyFallback : null}

      {isLoading ? (
        <View style={styles.overlay} pointerEvents="none">
          <ActivityIndicator accessibilityLabel={loadingLabel} color={indicatorColor ?? colors.link} />
        </View>
      ) : null}

      {isFailed ? (
        <View style={[styles.overlay, compact ? styles.compactOverlay : styles.errorOverlay]}>
          <Text
            style={[
              compact ? figmaType.captionStrong : figmaType.bodySmall,
              styles.errorText,
              { color: textColor ?? colors.muted },
            ]}
          >
            {errorLabel}
          </Text>
          {onRetry ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={retryLabel}
              onPress={onRetry}
              style={[
                styles.retryButton,
                compact && styles.compactRetryButton,
                { borderColor: colors.border, backgroundColor: colors.surface },
              ]}
            >
              <Text style={[compact ? figmaType.captionStrong : figmaType.button, { color: colors.primary }]}>
                {retryLabel}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    overflow: "hidden",
    justifyContent: "center",
    alignItems: "center",
  },
  image: {
    width: "100%",
    height: "100%",
  },
  overlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  errorOverlay: {
    padding: 16,
    gap: 10,
  },
  compactOverlay: {
    padding: 8,
    gap: 6,
  },
  errorText: {
    textAlign: "center",
  },
  retryButton: {
    minHeight: 40,
    minWidth: 96,
    paddingHorizontal: 16,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  compactRetryButton: {
    minHeight: 32,
    minWidth: 72,
    paddingHorizontal: 12,
  },
});
