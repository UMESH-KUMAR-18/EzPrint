/**
 * Full-screen viewer for the customer's own files. Documents show the real pages of the PDF we will
 * print (Word files after conversion); photos show the picture on the phone. If a page can't be
 * shown it says so: it never falls back to a stand-in.
 */
import { ChevronLeft, ChevronRight, FileWarning, X, ZoomIn, ZoomOut } from 'lucide-react-native';
import { useCallback, useRef, useState } from 'react';
import { FlatList, Modal, StyleSheet, Text, useWindowDimensions, View, type LayoutChangeEvent } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/Button';
import { PressableScale } from '@/components/ui/PressableScale';
import { Skeleton } from '@/components/ui/Skeleton';
import { MAX_ZOOM, ZoomableImage } from '@/components/upload/ZoomableImage';
import { Fonts, Layout, LightPalette, Radii, Space, Typography } from '@/constants/designTokens';
import { createStyles, useTheme } from '@/context/ThemeContext';
import type { DraftFile } from '@/context/OrderDraftContext';
import { fileDetails, isImage } from '@/lib/files';
import { previewPageUrl, renewPreview } from '@/services/api';

/** A4, until the page itself tells us its shape. */
const A4_RATIO = 210 / 297;

interface Slide {
  key: string;
  file: DraftFile;
  /** 1-based page of a document; null for a photo. */
  page: number | null;
}

/** A document opens its own pages; a photo opens alongside the order's other photos. */
function slidesFor(file: DraftFile, files: DraftFile[]): Slide[] {
  if (isImage(file.mimeType)) {
    return files.filter((f) => isImage(f.mimeType)).map((f) => ({ key: f.key, file: f, page: null }));
  }
  return Array.from({ length: Math.max(1, file.pageCount ?? 1) }, (_, i) => ({ key: `${file.key}-${i + 1}`, file, page: i + 1 }));
}

function PreviewSlide({
  slide,
  token,
  box,
  zoom,
  onZoomChange,
  onRenew,
}: {
  slide: Slide;
  token: string | null;
  box: { width: number; height: number };
  zoom: number;
  onZoomChange: (zoom: number) => void;
  onRenew: () => Promise<void>;
}) {
  const { Palette } = useTheme();
  const styles = useStyles();
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [ratio, setRatio] = useState(A4_RATIO);
  const [retrying, setRetrying] = useState(false);
  const room = { width: box.width - Space.lg * 2, height: box.height - Space.lg * 2 };
  const width = Math.min(room.width, room.height * ratio);
  const size = { width, height: width / ratio };
  const uri = slide.page === null ? slide.file.uri : token ? previewPageUrl(token, slide.page, 'page') : null;

  if (state === 'failed' || !uri) {
    return (
      <View style={[styles.slide, box]}>
        <View style={styles.failedIcon}>
          <FileWarning size={28} color={Palette.textSecondary} strokeWidth={2} />
        </View>
        <Text style={styles.failedTitle}>We can’t show this {slide.page === null ? 'photo' : 'page'}</Text>
        <Text style={styles.failedText}>
          {slide.page === null
            ? 'This phone can’t display the picture, but it was uploaded as it is.'
            : 'Check your connection and try again. If it keeps happening, the file may be damaged or locked with a password, so please replace it.'}
        </Text>
        <Button
          label="Try again"
          variant="ghost"
          size="md"
          loading={retrying}
          onPress={() => {
            setRetrying(true);
            void onRenew().finally(() => {
              setRetrying(false);
              setState('loading');
            });
          }}
        />
      </View>
    );
  }

  return (
    <View style={[styles.slide, box]}>
      <View style={[styles.sheet, size]}>
        <ZoomableImage
          source={{ uri }}
          {...size}
          zoom={zoom}
          onZoomChange={onZoomChange}
          onLoad={(s) => {
            if (s.width && s.height) setRatio(s.width / s.height);
            setState('ready');
          }}
          onError={() => setState('failed')}
          label={slide.page === null ? slide.file.name : `Page ${slide.page} of ${slide.file.name}`}
        />
        {state === 'loading' ? (
          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            <Skeleton height="100%" radius={Radii.xs} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

function RoundButton({ icon: Icon, label, disabled, onPress }: { icon: typeof X; label: string; disabled?: boolean; onPress: () => void }) {
  const { Palette } = useTheme();
  const styles = useStyles();
  return (
    <PressableScale accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} scaleTo={0.9} style={[styles.round, disabled && styles.roundOff]}>
      <Icon size={20} color={Palette.textPrimary} strokeWidth={2.4} />
    </PressableScale>
  );
}

function Viewer({ file, files, onClose }: { file: DraftFile; files: DraftFile[]; onClose: () => void }) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const list = useRef<FlatList<Slide>>(null);
  const slides = slidesFor(file, files);
  const first = Math.max(0, slides.findIndex((s) => s.file.key === file.key));
  const [index, setIndex] = useState(first);
  const [zoom, setZoom] = useState(1);
  const [height, setHeight] = useState(0);
  const [token, setToken] = useState(file.previewToken ?? null);
  const box = { width: window.width, height };
  const current = slides[Math.min(index, slides.length - 1)];
  const many = slides.length > 1;

  const show = (next: number) => {
    setZoom(1);
    setIndex(next);
    list.current?.scrollToOffset({ offset: next * window.width, animated: true });
  };

  // Previews expire for privacy: trying again asks for a fresh link first.
  const renew = useCallback(async () => {
    if (!file.uploadId || isImage(file.mimeType)) return;
    const fresh = await renewPreview(file.uploadId).catch(() => null);
    if (fresh) setToken(fresh);
  }, [file.uploadId, file.mimeType]);

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <RoundButton icon={X} label="Close preview" onPress={onClose} />
        <View style={styles.headerText}>
          <Text style={styles.name} numberOfLines={1} accessibilityRole="header">
            {current.file.name}
          </Text>
          <Text style={[styles.details, Typography.tabularNums]} numberOfLines={1}>
            {fileDetails(current.file)}
          </Text>
        </View>
      </View>

      <View style={styles.stage} onLayout={(e: LayoutChangeEvent) => setHeight(e.nativeEvent.layout.height)}>
        {height > 0 ? (
          <FlatList
            ref={list}
            // Rotating the phone changes the page width, so start the list again on the same page.
            key={window.width}
            data={slides}
            keyExtractor={(s) => s.key}
            horizontal
            pagingEnabled
            // While zoomed, a drag looks around the page instead of turning it.
            scrollEnabled={zoom <= 1}
            showsHorizontalScrollIndicator={false}
            initialScrollIndex={index}
            getItemLayout={(_, i) => ({ length: window.width, offset: window.width * i, index: i })}
            initialNumToRender={1}
            maxToRenderPerBatch={2}
            windowSize={3}
            extraData={[index, zoom, token, height]}
            onMomentumScrollEnd={(e) => {
              const next = Math.round(e.nativeEvent.contentOffset.x / window.width);
              if (next !== index) {
                setZoom(1);
                setIndex(next);
              }
            }}
            renderItem={({ item, index: i }) => (
              <PreviewSlide slide={item} token={token} box={box} zoom={i === index ? zoom : 1} onZoomChange={setZoom} onRenew={renew} />
            )}
          />
        ) : null}
      </View>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, Space.md) }]}>
        <View style={styles.controls}>
          <RoundButton icon={ZoomOut} label="Zoom out" disabled={zoom <= 1} onPress={() => setZoom(Math.max(1, zoom - 1))} />
          <View style={styles.pager}>
            {many ? <RoundButton icon={ChevronLeft} label="Previous" disabled={index === 0} onPress={() => show(index - 1)} /> : null}
            <Text style={[styles.counter, Typography.tabularNums]} accessibilityLiveRegion="polite">
              {current.page === null ? 'Photo' : 'Page'} {index + 1} of {slides.length}
            </Text>
            {many ? <RoundButton icon={ChevronRight} label="Next" disabled={index === slides.length - 1} onPress={() => show(index + 1)} /> : null}
          </View>
          <RoundButton icon={ZoomIn} label="Zoom in" disabled={zoom >= MAX_ZOOM} onPress={() => setZoom(Math.min(MAX_ZOOM, zoom + 1))} />
        </View>
        <Text style={styles.note}>This is your file as uploaded. Your colour, size and finish choices are applied when we print.</Text>
      </View>
    </View>
  );
}

/** Opens when `file` is set. The Android back button closes it, like the ✕. */
export function FilePreviewModal({ file, files, onClose }: { file: DraftFile | null; files: DraftFile[]; onClose: () => void }) {
  const styles = useStyles();
  return (
    <Modal visible={file !== null} animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <GestureHandlerRootView style={styles.fill}>{file ? <Viewer key={file.key} file={file} files={files} onClose={onClose} /> : null}</GestureHandlerRootView>
    </Modal>
  );
}

const useStyles = createStyles(({ Palette, Elevation }) =>
  StyleSheet.create({
    fill: { flex: 1 },
    root: { flex: 1, backgroundColor: Palette.canvas },
    header: { flexDirection: 'row', alignItems: 'center', gap: Space.md, paddingHorizontal: Layout.screenPadding, paddingVertical: Space.sm },
    headerText: { flex: 1 },
    name: { ...Typography.cardTitle, color: Palette.textPrimary },
    details: { ...Typography.caption, fontFamily: Fonts.medium, color: Palette.textMuted, marginTop: Space.xxs },
    round: {
      width: Layout.minTouchTarget,
      height: Layout.minTouchTarget,
      borderRadius: Radii.md,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: Palette.surface,
      borderWidth: 1,
      borderColor: Palette.border,
    },
    roundOff: { opacity: 0.4 },
    stage: { flex: 1, overflow: 'hidden' },
    slide: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: Space.lg, gap: Space.sm },
    // Paper is white in both themes.
    sheet: { backgroundColor: LightPalette.surface, ...Elevation.card },
    failedIcon: { width: 60, height: 60, borderRadius: Radii.pill, backgroundColor: Palette.surfaceSubtle, alignItems: 'center', justifyContent: 'center' },
    failedTitle: { ...Typography.sectionTitle, color: Palette.textPrimary, textAlign: 'center' },
    failedText: { ...Typography.body, color: Palette.textMuted, textAlign: 'center', maxWidth: 320, marginBottom: Space.sm },
    footer: { gap: Space.sm, paddingTop: Space.md, paddingHorizontal: Layout.screenPadding, backgroundColor: Palette.surface, ...Elevation.stickyBar },
    controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    pager: { flexDirection: 'row', alignItems: 'center', gap: Space.md },
    counter: { ...Typography.label, color: Palette.textPrimary, minWidth: 92, textAlign: 'center' },
    note: { ...Typography.caption, fontFamily: Fonts.medium, color: Palette.textMuted, textAlign: 'center' },
  })
);
