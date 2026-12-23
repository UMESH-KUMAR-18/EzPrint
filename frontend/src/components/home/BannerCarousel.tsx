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
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';

import { PressableScale } from '@/components/ui/PressableScale';
import { Skeleton } from '@/components/ui/Skeleton';
import { Fonts, Layout, Motion, Palette, Radii, Space, Typography } from '@/constants/designTokens';
import type { Banner } from '@/services/api';

const GAP = Space.md;

function openBanner(banner: Banner) {
  if (banner.action_type === 'service' && banner.action_value) {
    router.push({ pathname: '/service/[slug]', params: { slug: banner.action_value } });
  } else if (banner.action_type === 'url' && banner.action_value?.startsWith('https://')) {
    void WebBrowser.openBrowserAsync(banner.action_value);
  }
}

function Slide({
  banner,
  index,
  width,
  scrollX,
}: {
  banner: Banner;
  index: number;
  width: number;
  scrollX: SharedValue<number>;
}) {
  const interval = width + GAP;
  const input = [(index - 1) * interval, index * interval, (index + 1) * interval];
  const cardStyle = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(scrollX.get(), input, [0.94, 1, 0.94], Extrapolation.CLAMP) }],
  }));
  const imageStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: interpolate(scrollX.get(), input, [-width * 0.12, 0, width * 0.12], Extrapolation.CLAMP) }],
  }));
  const hasCopy = Boolean(banner.title || banner.subtitle || banner.cta_label);
  const tappable = banner.action_type === 'service' || banner.action_type === 'url';

  return (
    <Animated.View style={[{ width, height: width / Layout.bannerAspectRatio }, styles.slide, cardStyle]}>
      <PressableScale
        accessibilityRole={tappable ? 'button' : 'image'}
        accessibilityLabel={[banner.title, banner.subtitle].filter(Boolean).join('. ') || 'Promotional banner'}
        disabled={!tappable}
        onPress={() => openBanner(banner)}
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
            colors={[Palette.bannerShade, Palette.bannerShadeClear]}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 0.85, y: 0.5 }}
            style={StyleSheet.absoluteFill}
          />
        ) : null}
        {hasCopy ? (
          <View style={styles.copy}>
            {banner.title ? (
              <Text style={styles.title} numberOfLines={2}>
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
                <ArrowRight size={14} color={Palette.primary} strokeWidth={2.8} />
              </View>
            ) : null}
          </View>
        ) : null}
      </PressableScale>
    </Animated.View>
  );
}

function Dot({ index, width, scrollX, onPress }: { index: number; width: number; scrollX: SharedValue<number>; onPress: () => void }) {
  const interval = width + GAP;
  const style = useAnimatedStyle(() => {
    const progress = interpolate(
      scrollX.get(),
      [(index - 1) * interval, index * interval, (index + 1) * interval],
      [0, 1, 0],
      Extrapolation.CLAMP
    );
    return {
      width: 8 + progress * 16,
      opacity: 0.35 + progress * 0.65,
    };
  });
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Show banner ${index + 1}`} hitSlop={8} onPress={onPress}>
      <Animated.View style={[styles.dot, style]} />
    </Pressable>
  );
}

export function BannerCarousel({ banners, loading }: { banners: Banner[]; loading: boolean }) {
  const [containerWidth, setContainerWidth] = useState(0);
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  const scrollX = useSharedValue(0);
  const index = useRef(0);
  const pausedUntil = useRef(0);
  const dragging = useRef(false);
  const width = Math.max(0, containerWidth - Layout.screenPadding * 2);
  const interval = width + GAP;

  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollX.set(event.contentOffset.x);
    },
  });

  const goTo = useCallback(
    (next: number, animated = true) => {
      index.current = next;
      scrollRef.current?.scrollTo({ x: next * interval, animated });
    },
    [interval, scrollRef]
  );

  // Autoplay: slides move on their own and hold briefly after the user touches them.
  // A touch only ever holds for a few seconds. On Android, scrolling the page with a finger
  // on the banner cancels the touch without a "touch end", so an open-ended pause would stop
  // the slideshow for good. Only a real swipe of the banner holds until it ends.
  useEffect(() => {
    if (banners.length < 2 || width === 0) return;
    const timer = setInterval(() => {
      if (dragging.current || Date.now() < pausedUntil.current) return;
      goTo((index.current + 1) % banners.length);
    }, Motion.bannerAutoplayMs);
    return () => clearInterval(timer);
  }, [banners.length, goTo, width]);

  const hold = () => {
    pausedUntil.current = Date.now() + Motion.bannerResumeAfterMs;
  };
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
        <Skeleton height={(containerWidth - Layout.screenPadding * 2) / Layout.bannerAspectRatio || 160} radius={Radii.xl} />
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
            snapToInterval={interval}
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
              index.current = Math.round(e.nativeEvent.contentOffset.x / interval);
              endDrag();
            }}
            contentContainerStyle={{ paddingHorizontal: Layout.screenPadding, gap: GAP }}>
            {banners.map((banner, i) => (
              <Slide key={banner.id} banner={banner} index={i} width={width} scrollX={scrollX} />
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
  slide: { borderRadius: Radii.xl, overflow: 'hidden', backgroundColor: Palette.primary },
  imageWrap: { position: 'absolute', top: 0, bottom: 0, left: '-12%', right: '-12%' },
  copy: { position: 'absolute', left: Space.xl, bottom: Space.lg, right: '38%', gap: Space.xs },
  title: { ...Typography.sectionTitle, fontSize: 19, lineHeight: 23, color: Palette.textInverse, letterSpacing: -0.4 },
  subtitle: { ...Typography.caption, color: Palette.inverseMuted, fontFamily: Fonts.medium },
  cta: {
    marginTop: Space.xs,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    backgroundColor: Palette.surface,
    paddingHorizontal: Space.md,
    paddingVertical: Space.xs + 2,
    borderRadius: Radii.pill,
  },
  ctaText: { ...Typography.micro, color: Palette.primary },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: Space.xs + 2, marginTop: Space.md },
  dot: { height: 8, borderRadius: Radii.pill, backgroundColor: Palette.primary },
});
