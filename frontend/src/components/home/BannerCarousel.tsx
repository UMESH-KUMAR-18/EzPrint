import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { ArrowRight } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';

import { PressableScale } from '@/components/ui/PressableScale';
import { Skeleton } from '@/components/ui/Skeleton';
import { Fonts, Layout, LightPalette, Motion, Radii, Space, Typography } from '@/constants/designTokens';
import { useTheme } from '@/context/ThemeContext';
import type { Banner } from '@/services/api';

function openBanner(banner: Banner) {
  if (banner.action_type === 'service' && banner.action_value) {
    router.push({ pathname: '/service/[slug]', params: { slug: banner.action_value } });
  } else if (banner.action_type === 'url' && banner.action_value?.startsWith('https://')) {
    void WebBrowser.openBrowserAsync(banner.action_value);
  }
}

/** Coverflow look of a neighbour, one step away from the centre. */
const SIDE_SCALE = 0.86;
const SIDE_OPACITY = 0.55;
const SIDE_TILT_DEG = 26;
/** How far a neighbour slides in under the centre banner, as a fraction of its width. */
const SIDE_TUCK = 0.22;
const PERSPECTIVE = 900;

/**
 * Distance of a slide from the centre: -1 = waiting on the right, 0 = centred, 1 = gone past on the left.
 * With three or more banners the row wraps, so the first and last also have a neighbour on both sides.
 */
function offsetOf(scroll: number, index: number, count: number) {
  'worklet';
  const offset = scroll - index;
  return count > 2 ? offset - count * Math.round(offset / count) : offset;
}

function Slide({
  banner,
  index,
  count,
  width,
  scrollX,
  onPress,
}: {
  banner: Banner;
  index: number;
  count: number;
  width: number;
  scrollX: SharedValue<number>;
  onPress: (banner: Banner, index: number) => void;
}) {
  // Runs on the UI thread from the scroll position alone: no React render happens while swiping.
  const cardStyle = useAnimatedStyle(() => {
    const scroll = scrollX.get() / width;
    const offset = offsetOf(scroll, index, count);
    const wrapped = (scroll - index - offset) * width;
    const away = Math.min(Math.abs(offset), 1);
    return {
      opacity: interpolate(away, [0, 1], [1, SIDE_OPACITY]),
      // The centre banner sits in front, and hands over halfway through a swipe.
      zIndex: 10 - Math.round(Math.min(Math.abs(offset), 4) * 2),
      transform: [
        { perspective: PERSPECTIVE },
        { translateX: wrapped + interpolate(offset, [-1, 0, 1], [-width * SIDE_TUCK, 0, width * SIDE_TUCK], Extrapolation.CLAMP) },
        { scale: interpolate(away, [0, 1], [1, SIDE_SCALE]) },
        // The edge next to the centre banner leans away, so neighbours recede behind it.
        { rotateY: `${interpolate(offset, [-1, 0, 1], [-SIDE_TILT_DEG, 0, SIDE_TILT_DEG], Extrapolation.CLAMP)}deg` },
      ],
    };
  });
  const imageStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: interpolate(offsetOf(scrollX.get() / width, index, count), [-1, 0, 1], [-width * 0.08, 0, width * 0.08], Extrapolation.CLAMP) }],
  }));
  const hasCopy = Boolean(banner.title || banner.subtitle || banner.cta_label);
  const tappable = banner.action_type === 'service' || banner.action_type === 'url';

  return (
    <Animated.View style={[{ width, height: width / Layout.bannerAspectRatio }, styles.slide, cardStyle]}>
      <PressableScale
        accessibilityRole={tappable ? 'button' : 'image'}
        accessibilityLabel={[banner.title, banner.subtitle].filter(Boolean).join('. ') || 'Promotional banner'}
        onPress={() => onPress(banner, index)}
        hapticKind={tappable ? 'pill' : 'none'}
        scaleTo={0.98}
        style={styles.fill}>
        <Animated.View style={[styles.imageWrap, imageStyle]}>
          <Image
            source={{ uri: banner.image_url }}
            style={styles.fill}
            contentFit="cover"
            transition={300}
            cachePolicy="memory-disk"
          />
        </Animated.View>
        {hasCopy ? (
          <LinearGradient
            colors={[LightPalette.bannerShade, LightPalette.bannerShadeClear]}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 0.85, y: 0.5 }}
            style={StyleSheet.absoluteFill}
          />
        ) : null}
        {hasCopy ? (
          <View style={styles.copy}>
            {banner.title ? (
              <Text style={styles.title} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.85}>
                {banner.title}
              </Text>
            ) : null}
            {banner.subtitle ? (
              <Text style={styles.subtitle} numberOfLines={2}>
                {banner.subtitle}
              </Text>
            ) : null}
            {banner.cta_label ? (
              <View style={styles.cta}>
                <Text style={styles.ctaText}>{banner.cta_label}</Text>
                <ArrowRight size={14} color={LightPalette.primary} strokeWidth={2.8} />
              </View>
            ) : null}
          </View>
        ) : null}
      </PressableScale>
    </Animated.View>
  );
}

function Dot({ index, width, scrollX, onPress }: { index: number; width: number; scrollX: SharedValue<number>; onPress: () => void }) {
  const { Palette } = useTheme();
  const style = useAnimatedStyle(() => {
    const progress = interpolate(scrollX.get() / width, [index - 1, index, index + 1], [0, 1, 0], Extrapolation.CLAMP);
    return {
      width: 8 + progress * 16,
      opacity: 0.35 + progress * 0.65,
    };
  });
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Show banner ${index + 1}`} hitSlop={8} onPress={onPress}>
      <Animated.View style={[styles.dot, { backgroundColor: Palette.primaryBright }, style]} />
    </Pressable>
  );
}

/**
 * Home's promotional banners as a 3D coverflow: the active banner is centred and full size, its
 * neighbours lean back, smaller and dimmer, tucked behind it. Everything is driven by the scroll
 * position, so it tracks the finger exactly.
 */
export function BannerCarousel({ banners, loading }: { banners: Banner[]; loading: boolean }) {
  const [containerWidth, setContainerWidth] = useState(0);
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  const scrollX = useSharedValue(0);
  const index = useRef(0);
  const pausedUntil = useRef(0);
  const dragging = useRef(false);
  const reduceMotion = useReducedMotion();
  // A lone banner has no neighbours to show, so it keeps the normal screen margins.
  const side = banners.length > 1 ? Layout.bannerPeek : Layout.screenPadding;
  const width = Math.max(0, Math.min(containerWidth, Layout.maxContentWidth) - side * 2);
  const inset = (containerWidth - width) / 2;

  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollX.set(event.contentOffset.x);
    },
  });

  const goTo = useCallback(
    (next: number, animated = true) => {
      index.current = next;
      scrollRef.current?.scrollTo({ x: next * width, animated });
    },
    [width, scrollRef]
  );

  // Autoplay: slides move on their own and hold briefly after the user touches them.
  // A touch only ever holds for a few seconds. On Android, scrolling the page with a finger
  // on the banner cancels the touch without a "touch end", so an open-ended pause would stop
  // the slideshow for good. Only a real swipe of the banner holds until it ends.
  useEffect(() => {
    if (banners.length < 2 || width === 0 || reduceMotion) return;
    const timer = setInterval(() => {
      if (dragging.current || Date.now() < pausedUntil.current) return;
      goTo((index.current + 1) % banners.length);
    }, Motion.bannerAutoplayMs);
    return () => clearInterval(timer);
  }, [banners.length, goTo, reduceMotion, width]);

  const hold = useCallback(() => {
    pausedUntil.current = Date.now() + Motion.bannerResumeAfterMs;
  }, []);
  /** The centre banner opens its offer; a tap on a peeking neighbour brings it to the centre first. */
  const pressSlide = useCallback(
    (banner: Banner, i: number) => {
      if (Math.round(scrollX.get() / width) === i) {
        openBanner(banner);
        return;
      }
      hold();
      goTo(i);
    },
    [goTo, hold, scrollX, width]
  );

  const startDrag = () => {
    dragging.current = true;
    hold();
  };
  const endDrag = () => {
    dragging.current = false;
    hold();
  };

  if (loading) {
    return (
      <View style={styles.skeletonWrap} onLayout={(e: LayoutChangeEvent) => setContainerWidth(e.nativeEvent.layout.width)}>
        <Skeleton height={(containerWidth - Layout.screenPadding * 2) / Layout.bannerAspectRatio || 160} radius={Radii.lg} />
      </View>
    );
  }
  if (!banners.length) return null;

  return (
    <View onLayout={(e: LayoutChangeEvent) => setContainerWidth(e.nativeEvent.layout.width)}>
      {width > 0 ? (
        <>
          <Animated.ScrollView
            ref={scrollRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            snapToInterval={width}
            decelerationRate="fast"
            disableIntervalMomentum
            onScroll={onScroll}
            scrollEventThrottle={16}
            onTouchStart={hold}
            onTouchEnd={hold}
            onTouchCancel={hold}
            onScrollBeginDrag={startDrag}
            onScrollEndDrag={endDrag}
            onMomentumScrollEnd={(e) => {
              index.current = Math.round(e.nativeEvent.contentOffset.x / width);
              endDrag();
            }}
            contentContainerStyle={{ paddingHorizontal: inset }}>
            {banners.map((banner, i) => (
              <Slide key={banner.id} banner={banner} index={i} count={banners.length} width={width} scrollX={scrollX} onPress={pressSlide} />
            ))}
          </Animated.ScrollView>
          {banners.length > 1 ? (
            <View style={styles.dots}>
              {banners.map((banner, i) => (
                <Dot
                  key={banner.id}
                  index={i}
                  width={width}
                  scrollX={scrollX}
                  onPress={() => {
                    hold();
                    goTo(i);
                  }}
                />
              ))}
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  skeletonWrap: { paddingHorizontal: Layout.screenPadding },
  slide: { borderRadius: Radii.lg, overflow: 'hidden', backgroundColor: LightPalette.primary },
  imageWrap: { position: 'absolute', top: 0, bottom: 0, left: '-12%', right: '-12%' },
  copy: { position: 'absolute', left: Space.lg, bottom: Space.lg, right: '28%', gap: Space.xs },
  title: { ...Typography.title, color: LightPalette.textInverse },
  subtitle: { ...Typography.caption, color: LightPalette.inverseMuted, fontFamily: Fonts.medium, marginRight: Space.xl },
  cta: {
    marginTop: Space.xs,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    backgroundColor: LightPalette.surface,
    paddingHorizontal: Space.md,
    paddingVertical: Space.xs + 2,
    borderRadius: Radii.pill,
  },
  ctaText: { ...Typography.micro, color: LightPalette.primaryInk },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: Space.xs + 2, marginTop: Space.md },
  dot: { height: 8, borderRadius: Radii.pill },
});
