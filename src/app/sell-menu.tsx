import { router } from 'expo-router';
import { ScrollView } from 'react-native';

import { SellMenu } from '@/components/sell-menu';
import { Spacing } from '@/constants/theme';
import { makeStyles } from '@/lib/theme';

/** The (+) tab's sheet (`Mobile · Sell Menu`). Guests see it too; each choice asks them to log in. */
export default function SellMenuSheet() {
  const styles = useStyles();
  return (
    <ScrollView style={styles.fill} contentContainerStyle={styles.content}>
      <SellMenu onNavigate={() => router.back()} />
    </ScrollView>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { backgroundColor: c.surface },
  content: { padding: Spacing.md, paddingTop: Spacing.lg, paddingBottom: Spacing.xl },
}));
