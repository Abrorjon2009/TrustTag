// Hidden primitives gallery for visual checks (phase 5.2). Not linked from
// the app. Available in dev builds and on web (the owner reviews on the web
// deploy); native release builds redirect home. Sample labels are dev-only.
import React, { useState } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { Redirect } from 'expo-router';
import { useTheme } from '../design';
import { ActionStrip } from '../components/ActionStrip';
import { TabIcon } from '../components/TabIcon';
import type { AwaitingTrade } from '../context/InboxContext';
import {
  Avatar,
  Badge,
  Button,
  Card,
  Chip,
  Divider,
  EmptyState,
  IconButton,
  Input,
  ListRow,
  Money,
  Screen,
  Sheet,
  Skeleton,
  Text,
  useToast,
} from '../components/ui';

const mockTrade = (id: string, title: string, agreedPrice: number) =>
  ({ id, agreedPrice, product: { title, images: [] } }) as unknown as AwaitingTrade['trade'];

const MOCK_AWAITING: AwaitingTrade[] = [
  { trade: mockTrade('t1', 'iPhone 13, 128 GB', 6200000), action: 'pay' },
  { trade: mockTrade('t2', 'Velosiped Stels', 1450000), action: 'ship' },
  { trade: mockTrade('t3', 'PlayStation 5', 5900000), action: 'confirm' },
];

const ENABLED = __DEV__ || Platform.OS === 'web';

export default function DevUiRoute() {
  if (!ENABLED) return <Redirect href="/" />;
  return <DevUi />;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const { space } = useTheme();
  return (
    <View style={{ gap: space.md }}>
      <Text variant="label" tone="muted">
        {title}
      </Text>
      {children}
    </View>
  );
}

function DevUi() {
  const { space } = useTheme();
  const toast = useToast();
  const [balance, setBalance] = useState(1250000);
  const [count, setCount] = useState(3);
  const [chip, setChip] = useState('all');
  const [sheet, setSheet] = useState(false);
  const [loading, setLoading] = useState(false);
  const row = { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.md } as const;

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.xxl, paddingBottom: 64 }}>
        <Text variant="title">Primitives</Text>

        <Section title="Text">
          <Text variant="title">Title</Text>
          <Text variant="heading">Heading</Text>
          <Text variant="price">Price 450 000</Text>
          <Text variant="bodyStrong">Body strong</Text>
          <Text>Body text that wraps across lines to check leading and rhythm in a paragraph.</Text>
          <Text variant="label" tone="muted">Label muted</Text>
          <Text variant="small" tone="plum">Small plum</Text>
        </Section>

        <Section title="Money (tap to count up)">
          <Money amount={balance} size="hero" />
          <Money amount={balance} size="hero" tone="plum" />
          <View style={row}>
            <Money amount={balance} size="md" />
            <Money amount={35000} size="sm" tone="danger" sign="− " />
            <Money amount={120000} size="sm" tone="success" sign="+ " />
          </View>
          <View style={row}>
            <Button label="+ 250 000" size="sm" variant="secondary" onPress={() => setBalance((b) => b + 250000)} />
            <Button label="− 100 000" size="sm" variant="quiet" onPress={() => setBalance((b) => b - 100000)} />
          </View>
        </Section>

        <Section title="Button">
          <Button label="Pay into safe hold" icon="lock" fullWidth onPress={() => toast.show('Pressed')} />
          <View style={row}>
            <Button label="Secondary" variant="secondary" onPress={() => {}} />
            <Button label="Quiet" variant="quiet" onPress={() => {}} />
            <Button label="Danger" variant="danger" onPress={() => {}} />
          </View>
          <View style={row}>
            <Button
              label="Loading"
              loading={loading}
              onPress={() => {
                setLoading(true);
                setTimeout(() => setLoading(false), 1500);
              }}
            />
            <Button label="Disabled" disabled onPress={() => {}} />
            <Button label="Small" size="sm" variant="secondary" icon="plus" onPress={() => {}} />
          </View>
        </Section>

        <Section title="IconButton, Badge, Avatar">
          <View style={row}>
            <IconButton icon="bell" accessibilityLabel="Bell" onPress={() => setCount((c) => c + 1)} />
            <IconButton icon="search" variant="filled" accessibilityLabel="Search" onPress={() => {}} />
            <IconButton icon="trash" accessibilityLabel="Disabled" disabled onPress={() => {}} />
            <Badge count={count} />
            <Badge count={120} />
            <Badge dot />
            <Button label="Reset" size="sm" variant="quiet" onPress={() => setCount(0)} />
          </View>
          <View style={row}>
            <Avatar name="Aziza Karimova" size={48} />
            <Avatar name="Bek" />
            <Avatar name="Broken" uri="https://invalid.example/x.png" />
            <Avatar name="" size={32} />
          </View>
        </Section>

        <Section title="Chip">
          <View style={row}>
            {['all', 'phones', 'clothes', 'home'].map((c) => (
              <Chip key={c} label={c} selected={chip === c} onPress={() => setChip(c)} />
            ))}
            <Chip label="With icon" icon="filter" onPress={() => {}} />
          </View>
        </Section>

        <Section title="Input">
          <Input label="Phone" icon="phone" placeholder="+998 90 123 45 67" keyboardType="phone-pad" />
          <Input label="Amount" hint="Minimum 10 000 soʻm" placeholder="0" keyboardType="numeric" />
          <Input label="Card" error="Card number must be 16 digits" defaultValue="8600 12" />
          <Input label="Disabled" editable={false} defaultValue="Read only" />
        </Section>

        <Section title="Card + ListRow + Divider">
          <Card padding={0}>
            <ListRow icon="wallet" title="Wallet" subtitle="Top up and cash out" onPress={() => {}} />
            <Divider inset={68} />
            <ListRow icon="shield" title="Safe hold" trailing={<Money amount={450000} size="sm" tone="plum" />} />
            <Divider inset={68} />
            <ListRow leading={<Avatar name="Dilshod" />} title="Dilshod" subtitle="iPhone 13, 128 GB" trailing={<Badge count={2} />} onPress={() => {}} />
            <Divider inset={68} />
            <ListRow icon="logout" title="Log out" destructive onPress={() => {}} />
          </Card>
          <Card>
            <Text variant="bodyStrong">Plain card</Text>
            <Text tone="muted">Flat surface, 1px line border, no shadow.</Text>
          </Card>
        </Section>

        <Section title="Skeleton">
          <View style={row}>
            <Skeleton width={48} height={48} radius={24} />
            <View style={{ flex: 1, gap: space.sm }}>
              <Skeleton width="70%" />
              <Skeleton width="40%" height={12} />
            </View>
          </View>
          <Skeleton height={160} radius={16} />
        </Section>

        <Section title="Sheet + Toast">
          <View style={row}>
            <Button label="Open sheet" variant="secondary" onPress={() => setSheet(true)} />
            <Button label="Toast" variant="quiet" onPress={() => toast.show('Saved')} />
            <Button label="Success" variant="quiet" onPress={() => toast.show('Money released to seller', { tone: 'success' })} />
            <Button label="Error" variant="quiet" onPress={() => toast.show('Network error, try again', { tone: 'danger' })} />
          </View>
        </Section>

        <Section title="Navigation: ActionStrip + tab marks">
          <View style={{ marginHorizontal: -space.lg }}>
            <ActionStrip items={MOCK_AWAITING} onOpen={(id) => toast.show(`Open trade ${id}`)} />
          </View>
          <View style={row}>
            <TabIcon name="home" focused />
            <TabIcon name="chat" focused={false} count={3} />
            <TabIcon name="chat" focused={false} count={12} />
            <TabIcon name="chat" focused={false} mark="action" />
            <TabIcon name="wallet" focused={false} mark="held" />
            <TabIcon name="user" focused={false} />
          </View>
        </Section>

        <Section title="EmptyState">
          <Card padding={0}>
            <EmptyState icon="chat" title="No chats yet" message="Start one from any listing." actionLabel="Go to market" actionIcon="store" onAction={() => {}} />
          </Card>
          <Card padding={0}>
            <EmptyState loading message="Loading products" />
          </Card>
        </Section>
      </ScrollView>

      <Sheet visible={sheet} onClose={() => setSheet(false)} title="Sort by">
        <View style={styles.sheetBody}>
          <ListRow title="Newest first" onPress={() => setSheet(false)} />
          <Divider />
          <ListRow title="Price: low to high" onPress={() => setSheet(false)} />
          <Divider />
          <ListRow title="Price: high to low" onPress={() => setSheet(false)} />
        </View>
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  sheetBody: { marginHorizontal: -16 },
});
