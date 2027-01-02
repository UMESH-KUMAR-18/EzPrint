import { CircleAlert, Pencil, Trash2 } from 'lucide-react-native';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Card, ChipList } from '@/components/ui/Common';
import { PressableScale } from '@/components/ui/PressableScale';
import { Skeleton } from '@/components/ui/Skeleton';
import { FileThumb } from '@/components/upload/UploadedFiles';
import { Fonts, Layout, Radii, Space, Typography } from '@/constants/designTokens';
import { visualFor } from '@/constants/services';
import type { CartItem, DraftFile } from '@/context/CartContext';
import { createStyles, useTheme } from '@/context/ThemeContext';
import { fileDetails } from '@/lib/files';
import { rupees } from '@/lib/format';
import type { CartItemQuote } from '@/services/api';

/** One service in the cart: what it prints, its options and its own price (before delivery). */
export function CartItemCard({
  item,
  price,
  onPreview,
  onEdit,
  onRemove,
}: {
  item: CartItem;
  price: CartItemQuote | null;
  onPreview: (file: DraftFile) => void;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const { Palette } = useTheme();
  const styles = useStyles();
  const v = visualFor(item.service.slug, Palette);
  const Icon = v.icon;
  const quote = price?.quote;
  return (
    <Card style={styles.card}>
      <View style={styles.top}>
        <View style={[styles.icon, { backgroundColor: v.tint }]}>
          <Icon size={22} color={v.ink} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.title}>{item.service.name}</Text>
          {quote ? <Text style={[styles.meta, Typography.tabularNums]}>{quote.summary}</Text> : null}
        </View>
        {quote ? <Text style={[styles.price, Typography.tabularNums]}>{rupees(quote.subtotal)}</Text> : price ? null : <Skeleton width={48} height={18} />}
      </View>

      {price?.error ? (
        <View style={styles.error} accessibilityRole="alert">
          <CircleAlert size={16} color={Palette.error} strokeWidth={2.4} />
          <Text style={styles.errorText}>{price.error} Edit or remove this item to continue.</Text>
        </View>
      ) : null}

      {item.files.length === 1 ? (
        <PressableScale onPress={() => onPreview(item.files[0])} style={styles.fileRow} scaleTo={0.99} accessibilityLabel={`Preview ${item.files[0].name}`}>
          <View style={styles.thumb}>
            <FileThumb file={item.files[0]} tiny />
          </View>
          <View style={styles.flex}>
            <Text style={styles.fileName} numberOfLines={1}>
              {item.files[0].name}
            </Text>
            <Text style={[styles.meta, Typography.tabularNums]}>{fileDetails(item.files[0])}</Text>
          </View>
        </PressableScale>
      ) : item.files.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.stripWrap} contentContainerStyle={styles.strip}>
          {item.files.map((file) => (
            <PressableScale key={file.key} onPress={() => onPreview(file)} style={styles.thumb} accessibilityLabel={`Preview ${file.name}`}>
              <FileThumb file={file} tiny />
            </PressableScale>
          ))}
        </ScrollView>
      ) : null}

      <ChipList labels={quote?.preference_labels ?? []} />
      {item.notes ? <Text style={styles.notes}>“{item.notes}”</Text> : null}

      <View style={styles.actions}>
        <PressableScale onPress={onEdit} style={styles.action} accessibilityLabel={`Edit ${item.service.name}`}>
          <Pencil size={16} color={Palette.primaryInk} strokeWidth={2.3} />
          <Text style={styles.actionText}>Edit</Text>
        </PressableScale>
        <PressableScale onPress={onRemove} style={styles.action} accessibilityLabel={`Remove ${item.service.name}`}>
          <Trash2 size={16} color={Palette.error} strokeWidth={2.3} />
          <Text style={[styles.actionText, { color: Palette.error }]}>Remove</Text>
        </PressableScale>
      </View>
    </Card>
  );
}

const useStyles = createStyles(({ Palette }) =>
  StyleSheet.create({
    flex: { flex: 1 },
    card: { gap: Space.md, paddingBottom: Space.sm },
    top: { flexDirection: 'row', alignItems: 'center', gap: Space.md },
    icon: { width: 44, height: 44, borderRadius: Radii.md, alignItems: 'center', justifyContent: 'center' },
    title: { ...Typography.cardTitle, color: Palette.textPrimary },
    meta: { ...Typography.caption, fontFamily: Fonts.medium, color: Palette.textMuted, marginTop: Space.xxs },
    price: { ...Typography.cardTitle, color: Palette.textPrimary },
    error: { flexDirection: 'row', gap: Space.sm, padding: Space.md, borderRadius: Radii.sm, backgroundColor: Palette.errorSoft },
    errorText: { ...Typography.label, color: Palette.error, flex: 1 },
    fileRow: { flexDirection: 'row', alignItems: 'center', gap: Space.md },
    fileName: { ...Typography.label, color: Palette.textPrimary },
    stripWrap: { marginHorizontal: -Space.lg },
    strip: { gap: Space.sm, paddingHorizontal: Space.lg },
    thumb: { width: 48, height: 60, borderRadius: Radii.xs, overflow: 'hidden', borderWidth: 1, borderColor: Palette.border, backgroundColor: Palette.surfaceSubtle },
    notes: { ...Typography.caption, color: Palette.textSecondary, fontStyle: 'italic', fontFamily: Fonts.medium },
    actions: { flexDirection: 'row', gap: Space.xl, borderTopWidth: 1, borderTopColor: Palette.border, paddingTop: Space.xs },
    action: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: Layout.minTouchTarget },
    actionText: { ...Typography.label, color: Palette.primaryInk },
  })
);
