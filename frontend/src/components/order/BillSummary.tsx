import { StyleSheet, Text, View } from 'react-native';

import { Card, CardLabel } from '@/components/ui/Common';
import { Fonts, Space, Typography } from '@/constants/designTokens';
import { createStyles } from '@/context/ThemeContext';
import { rupees } from '@/lib/format';
import type { Quote } from '@/services/api';

function Row({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  const styles = useStyles();
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <Text style={[styles.value, Typography.tabularNums, accent && styles.accent]}>{value}</Text>
    </View>
  );
}

/**
 * The full bill, line by line, exactly as the server priced it: every charge, the delivery fee
 * (or "Free"), then the total. Used at checkout and on the order page so both read the same.
 */
export function BillSummary({
  quote,
  totalLabel = 'To pay',
  total = quote.total,
  footnote,
}: {
  quote: Pick<Quote, 'lines' | 'delivery_label' | 'delivery_fee' | 'total'>;
  totalLabel?: string;
  /** Defaults to the quote's total; the order page passes the amount actually charged. */
  total?: number;
  footnote?: string | null;
}) {
  const styles = useStyles();
  return (
    <Card style={styles.card}>
      <CardLabel>Bill details</CardLabel>
      {quote.lines.map((line, i) => (
        <Row key={`${i}-${line.label}`} label={line.label} value={line.amount < 0 ? `−${rupees(-line.amount)}` : rupees(line.amount)} accent={line.amount < 0} />
      ))}
      <Row label={quote.delivery_label} value={quote.delivery_fee === 0 ? 'Free' : rupees(quote.delivery_fee)} accent={quote.delivery_fee === 0} />
      <View style={styles.divider} />
      <View style={styles.row}>
        <Text style={styles.totalLabel}>{totalLabel}</Text>
        <Text style={[styles.totalValue, Typography.tabularNums]}>{rupees(total)}</Text>
      </View>
      {footnote ? <Text style={styles.footnote}>{footnote}</Text> : null}
    </Card>
  );
}

const useStyles = createStyles(({ Palette }) => StyleSheet.create({
  card: { gap: Space.md },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Space.md },
  label: { ...Typography.body, color: Palette.textSecondary, flex: 1 },
  value: { ...Typography.body, fontFamily: Fonts.bold, color: Palette.textPrimary },
  // Savings and free delivery read in brand indigo (emerald is reserved for the SLA and delivered).
  accent: { color: Palette.primaryBright },
  divider: { height: 1, backgroundColor: Palette.border },
  totalLabel: { ...Typography.cardTitle, color: Palette.textPrimary },
  totalValue: { ...Typography.price, color: Palette.textPrimary },
  footnote: { ...Typography.caption, fontFamily: Fonts.medium, color: Palette.textMuted },
}));
