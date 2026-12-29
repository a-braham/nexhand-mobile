import { ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SellMenu } from '@/components/sell-menu';
import { Spacing } from '@/constants/theme';
import { makeStyles } from '@/lib/theme';

/**
 * The (+) tab. Its button opens the Sell menu sheet (`/sell-menu`) instead of this screen; this is only
 * reached through a direct link, and shows the same menu.
 */
export default function SellTab() {
  const styles = useStyles();
  return (
    <SafeAreaView style={styles.fill} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.content}>
        <SellMenu />
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1, backgroundColor: c.canvas },
  content: { padding: Spacing.md },
}));
