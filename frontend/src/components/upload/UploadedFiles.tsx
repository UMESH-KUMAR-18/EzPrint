import { Image } from 'expo-image';
import { CircleCheck, Eye, FileWarning, Maximize2, RefreshCw, RotateCw, Trash2, type LucideIcon } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut, LinearTransition, useAnimatedStyle, withTiming } from 'react-native-reanimated';

import { PressableScale } from '@/components/ui/PressableScale';
import { Skeleton } from '@/components/ui/Skeleton';
import { Fonts, Layout, LightPalette, Motion, Radii, Space, Typography } from '@/constants/designTokens';
import { createStyles, useTheme } from '@/context/ThemeContext';
import type { DraftFile } from '@/context/CartContext';
import { fileDetails, isImage, typeLabel, WORD_TYPES } from '@/lib/files';
import { previewPageUrl } from '@/services/api';

function ProgressBar({ progress }: { progress: number }) {
  const styles = useStyles();
  const style = useAnimatedStyle(() => ({ width: withTiming(`${Math.round(progress * 100)}%`, { duration: Motion.fastTransitionMs }) }));
  return (
    <View style={styles.progressTrack}>
      <Animated.View style={[styles.progressFill, style]} />
    </View>
  );
}

/** The photo itself, or the document's real first page. Never a stand-in picture. */
export function FileThumb({ file, fit = 'cover', tiny = false }: { file: DraftFile; fit?: 'cover' | 'contain'; tiny?: boolean }) {
  const { Palette } = useTheme();
  const styles = useStyles();
  // Remember which picture failed, so a replaced or renewed file gets a fresh try.
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const uri = isImage(file.mimeType) ? file.uri : file.previewToken ? previewPageUrl(file.previewToken, 1, 'thumb') : null;

  if (file.status === 'uploading' && !uri) return <Skeleton height="100%" radius={0} />;
  if (!uri || failedUri === uri) {
    return (
      <View style={styles.noThumb}>
        <FileWarning size={22} color={Palette.textMuted} strokeWidth={2} />
        {tiny ? null : <Text style={styles.noThumbText}>{file.status === 'error' ? typeLabel(file.mimeType) : 'No preview'}</Text>}
      </View>
    );
  }
  return (
    <Image
      source={{ uri }}
      style={styles.fill}
      contentFit={fit}
      // Documents are cropped from the top, where a title or letterhead tells them apart.
      contentPosition={isImage(file.mimeType) ? 'center' : 'top'}
      cachePolicy="memory"
      transition={Motion.fastTransitionMs}
      accessibilityIgnoresInvertColors
      onError={() => setFailedUri(uri)}
    />
  );
}

function Action({ icon: Icon, label, name, onPress, danger, compact }: { icon: LucideIcon; label: string; name: string; onPress: () => void; danger?: boolean; compact: boolean }) {
  const { Palette } = useTheme();
  const styles = useStyles();
  const color = danger ? Palette.error : Palette.primaryInk;
  return (
    <PressableScale accessibilityLabel={`${label} ${name}`} onPress={onPress} scaleTo={0.94} style={[styles.action, danger && styles.actionDanger]}>
      <Icon size={17} color={color} strokeWidth={2.3} />
      {compact ? null : (
        <Text style={[styles.actionText, { color }]} numberOfLines={1}>
          {label}
        </Text>
      )}
    </PressableScale>
  );
}

interface FileActions {
  onPreview: (file: DraftFile) => void;
  onReplace: (file: DraftFile) => void;
  onRemove: (file: DraftFile) => void;
  onRetry: (file: DraftFile) => void;
}

function FileCard({ file, compact, onPreview, onReplace, onRemove, onRetry }: FileActions & { file: DraftFile; compact: boolean }) {
  const { Palette } = useTheme();
  const styles = useStyles();
  const uploading = file.status === 'uploading';
  const failed = file.status === 'error';
  // All bytes are sent; the server is still counting pages (or turning a Word file into a PDF).
  const preparing = uploading && file.progress >= 1;
  const canPreview = isImage(file.mimeType) || file.status === 'done';

  return (
    <Animated.View entering={FadeIn.duration(Motion.fastTransitionMs)} exiting={FadeOut} layout={LinearTransition.springify()} style={[styles.card, compact && styles.cardCompact]}>
      <PressableScale
        accessibilityLabel={`Preview ${file.name}`}
        disabled={!canPreview}
        onPress={() => onPreview(file)}
        scaleTo={0.98}
        style={[styles.thumb, compact ? styles.thumbCompact : styles.thumbLarge]}>
        <FileThumb file={file} fit={compact ? 'cover' : 'contain'} />
        {canPreview ? (
          <View style={styles.expand}>
            <Maximize2 size={13} color={LightPalette.textInverse} strokeWidth={2.6} />
          </View>
        ) : null}
        <View style={styles.type}>
          <Text style={styles.typeText}>{typeLabel(file.mimeType)}</Text>
        </View>
      </PressableScale>

      <View style={styles.info}>
        <Text style={styles.name} numberOfLines={1}>
          {file.name}
        </Text>
        <Text style={[styles.details, Typography.tabularNums]} numberOfLines={1}>
          {fileDetails(file)}
        </Text>
        {uploading ? (
          <>
            <Text style={[styles.status, Typography.tabularNums]} numberOfLines={1}>
              {!preparing ? `Uploading ${Math.round(file.progress * 100)}%` : WORD_TYPES.includes(file.mimeType) ? 'Converting to PDF…' : 'Preparing…'}
            </Text>
            <ProgressBar progress={file.progress} />
          </>
        ) : failed ? (
          <Text style={styles.error} accessibilityRole="alert" numberOfLines={compact ? 3 : undefined}>
            {file.error ?? 'Upload failed'}
          </Text>
        ) : (
          <View style={styles.doneRow}>
            <CircleCheck size={14} color={Palette.primaryBright} strokeWidth={2.6} />
            <Text style={styles.status}>Uploaded</Text>
          </View>
        )}
      </View>

      <View style={styles.actions}>
        {failed ? (
          <Action compact={compact} icon={RotateCw} label="Retry" name={file.name} onPress={() => onRetry(file)} />
        ) : canPreview ? (
          <Action compact={compact} icon={Eye} label="Preview" name={file.name} onPress={() => onPreview(file)} />
        ) : null}
        <Action compact={compact} icon={RefreshCw} label="Replace" name={file.name} onPress={() => onReplace(file)} />
        <Action compact={compact} icon={Trash2} label="Remove" name={file.name} danger onPress={() => onRemove(file)} />
      </View>
    </Animated.View>
  );
}

/** One file gets a large preview; several become a swipeable row of cards. */
export function UploadedFiles({ files, ...actions }: FileActions & { files: DraftFile[] }) {
  const styles = useStyles();
  if (files.length === 1) return <FileCard key={files[0].key} file={files[0]} compact={false} {...actions} />;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.rowWrap} contentContainerStyle={styles.row}>
      {files.map((file) => (
        <FileCard key={file.key} file={file} compact {...actions} />
      ))}
    </ScrollView>
  );
}

const CARD_WIDTH = 168;

const useStyles = createStyles(({ Palette }) =>
  StyleSheet.create({
    fill: { width: '100%', height: '100%' },
    // The row runs to the card's edges, so a half-visible file shows there is more to swipe.
    rowWrap: { marginHorizontal: -Space.lg },
    row: { gap: Space.md, paddingHorizontal: Space.lg },
    card: { gap: Space.md },
    cardCompact: { width: CARD_WIDTH, gap: Space.sm },
    thumb: { borderRadius: Radii.md, overflow: 'hidden', borderWidth: 1, borderColor: Palette.border, backgroundColor: Palette.surfaceSubtle },
    thumbLarge: { height: 240 },
    thumbCompact: { height: 150 },
    noThumb: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Space.xs },
    noThumbText: { ...Typography.caption, color: Palette.textMuted },
    expand: {
      position: 'absolute',
      top: Space.sm,
      right: Space.sm,
      width: 28,
      height: 28,
      borderRadius: Radii.xs,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: LightPalette.scrim,
    },
    type: { position: 'absolute', left: Space.sm, bottom: Space.sm, paddingHorizontal: Space.sm, paddingVertical: Space.xxs, borderRadius: Radii.pill, backgroundColor: LightPalette.scrim },
    typeText: { ...Typography.micro, color: LightPalette.textInverse },
    info: { gap: Space.xxs },
    name: { ...Typography.bodyStrong, color: Palette.textPrimary },
    details: { ...Typography.caption, fontFamily: Fonts.medium, color: Palette.textMuted },
    doneRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
    status: { ...Typography.caption, color: Palette.primaryBright },
    error: { ...Typography.caption, color: Palette.error },
    progressTrack: { height: 5, borderRadius: Radii.pill, backgroundColor: Palette.surfaceSubtle, marginTop: Space.xs, overflow: 'hidden' },
    progressFill: { height: 5, borderRadius: Radii.pill, backgroundColor: Palette.primaryBright },
    actions: { flexDirection: 'row', gap: Space.sm, marginTop: 'auto' },
    action: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: Space.xs,
      minHeight: Layout.minTouchTarget,
      borderRadius: Radii.sm,
      backgroundColor: Palette.primarySoft,
    },
    actionDanger: { backgroundColor: Palette.errorSoft },
    actionText: { ...Typography.label },
  })
);
