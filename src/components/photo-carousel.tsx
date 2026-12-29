/** Swipeable item photos with page dots. */
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { useState } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';

import { Spacing } from '@/constants/theme';
import { makeStyles, useColors } from '@/lib/theme';

/** Photo height / width: close to square, as in the item frames, while leaving room for the details. */
const RATIO = 0.9;

export function PhotoCarousel({ photos }: { photos: { url: string }[] }) {
  const colors = useColors();
  const styles = useStyles();
  const { width: windowWidth } = useWindowDimensions();
  const width = Math.min(windowWidth, 720);
  const [index, setIndex] = useState(0);

  if (photos.length === 0) {
    return (
      <View style={[styles.empty, { width, height: width * RATIO }]}>
        <Ionicons name="image-outline" size={48} color={colors.inkMuted} />
      </View>
    );
  }

  return (
    <View>
      <ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
        onScroll={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
        scrollEventThrottle={64}>
        {photos.map((photo, i) => (
          <Image
            key={`${photo.url}-${i}`}
            source={{ uri: photo.url }}
            style={{ width, height: width * RATIO, backgroundColor: colors.muted }}
            contentFit="cover"
            transition={150}
          />
        ))}
      </ScrollView>
      {photos.length > 1 ? (
        <View style={styles.dots}>
          {photos.map((photo, i) => (
            <View key={`${photo.url}-dot-${i}`} style={[styles.dot, i === index && styles.dotActive]} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  empty: { alignItems: 'center', justifyContent: 'center', backgroundColor: c.muted },
  dots: {
    position: 'absolute',
    bottom: Spacing.md,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
  },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: c.scrim, opacity: 0.7 },
  dotActive: { width: 20, backgroundColor: c.scrim, opacity: 1 },
}));
