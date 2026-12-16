/** Swipeable item photos with page dots. */
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { Colors, Spacing } from '@/constants/theme';

export function PhotoCarousel({ photos }: { photos: { url: string }[] }) {
  const { width: windowWidth } = useWindowDimensions();
  const width = Math.min(windowWidth, 720);
  const [index, setIndex] = useState(0);

  if (photos.length === 0) {
    return (
      <View style={[styles.empty, { width, height: width * 0.75 }]}>
        <Ionicons name="image-outline" size={48} color={Colors.textSecondary} />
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
            style={{ width, height: width * 0.75, backgroundColor: Colors.surface }}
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

const styles = StyleSheet.create({
  empty: { alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.surface },
  dots: {
    position: 'absolute',
    bottom: Spacing.sm,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
  },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.6)' },
  dotActive: { backgroundColor: Colors.white },
});
