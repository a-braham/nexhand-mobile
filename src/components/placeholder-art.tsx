/**
 * Labelled placeholder for image slots that aren't API photos (welcome art, empty and offline illustrations,
 * the guest log-in sheet art, …). The owner supplies real photos later: each slot has a matching SVG in
 * `assets/placeholders/` and a row in its README saying where it appears and what photo it should become.
 *
 * The label is for the owner, so it stays English and is hidden from screen readers.
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import { type StyleProp, View, type ViewStyle } from 'react-native';

import type { IconName } from '@/components/common';
import { Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { makeStyles, useColors } from '@/lib/theme';

export function PlaceholderArt({
  file,
  label,
  size,
  icon = 'image-outline',
  aspectRatio,
  compact = false,
  style,
}: {
  /** File name in assets/placeholders/, e.g. "welcome-photo.svg". */
  file: string;
  /** What the photo should show, e.g. "Welcome photo (people trading at a Kigali market)". */
  label: string;
  /** Intended size, e.g. "1200×1600". */
  size: string;
  icon?: IconName;
  aspectRatio?: number;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <View
      style={[styles.box, aspectRatio ? { aspectRatio } : null, style]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants">
      <Ionicons name={icon} size={compact ? 28 : 40} color={colors.primary} />
      <Label style={styles.tag}>PLACEHOLDER</Label>
      {compact ? null : (
        <>
          <Label style={styles.label} numberOfLines={3}>
            {label}, {size}
          </Label>
          <Label style={styles.file} numberOfLines={1}>
            assets/placeholders/{file}
          </Label>
        </>
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  box: {
    backgroundColor: c.primarySoft,
    borderRadius: Radius.lg,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: c.primary,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.md,
    gap: 4,
    overflow: 'hidden',
  },
  tag: { fontSize: 11, fontWeight: '800', letterSpacing: 1.2, color: c.primaryStrong },
  label: { fontSize: 13, color: c.primaryStrong, textAlign: 'center' },
  file: { fontSize: 11, color: c.inkMuted },
}));
