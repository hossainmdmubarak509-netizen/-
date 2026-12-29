import { DigitalServiceItem, NidOrderRequest } from '../types/telecom';

export interface OrderedOrderField {
  key: string;
  serial?: number;
  label: string;
  value: string;
  type?: string;
  isOptional?: boolean;
}

const STANDARD_KEYS = new Set(['name', 'nidNumber', 'dateOfBirth', 'upazila', 'district']);

function extractTimestampOrder(key: string): number | null {
  const match = /^(?:field|doc)_(\d+)$/.exec(key);
  return match ? Number(match[1]) : null;
}

/**
 * Resolves an order's formData entries into the exact serial order and human-readable
 * labels defined on its matching DigitalServiceItem. Any legacy or removed keys fall
 * back to deterministic timestamp order so they are never scrambled.
 */
export function getOrderedOrderFields(
  order: NidOrderRequest,
  digitalServices: DigitalServiceItem[]
): {
  service: DigitalServiceItem | undefined;
  orderedFields: OrderedOrderField[];
  usedStandardKeys: Set<string>;
} {
  const formData = order.formData || {};
  const service =
    (order.serviceId && digitalServices.find((s) => s.id === order.serviceId)) ||
    digitalServices.find((s) => s.title === order.serviceTitle) ||
    digitalServices.find(
      (s) => s.title.trim().toLowerCase() === order.serviceTitle.trim().toLowerCase()
    );

  const orderedFields: OrderedOrderField[] = [];
  const consumedKeys = new Set<string>();
  const usedStandardKeys = new Set<string>();

  if (service && Array.isArray(service.fields) && service.fields.length > 0) {
    service.fields.forEach((field, idx) => {
      const rawVal = formData[field.id];
      const value = typeof rawVal === 'string' ? rawVal.trim() : '';
      if (!value) return;

      consumedKeys.add(field.id);
      if (STANDARD_KEYS.has(field.id)) {
        usedStandardKeys.add(field.id);
      }

      orderedFields.push({
        key: field.id,
        serial: idx + 1,
        label: field.label,
        value,
        type: field.type,
        isOptional: !field.required,
      });
    });
  }

  const leftoverEntries = Object.entries(formData)
    .filter(([k, v]) => {
      if (consumedKeys.has(k)) return false;
      if (STANDARD_KEYS.has(k)) return false;
      return typeof v === 'string' && v.trim().length > 0;
    })
    .sort(([a], [b]) => {
      const ta = extractTimestampOrder(a);
      const tb = extractTimestampOrder(b);
      if (ta !== null && tb !== null) return ta - tb;
      if (ta !== null) return -1;
      if (tb !== null) return 1;
      return a.localeCompare(b);
    });

  for (const [k, v] of leftoverEntries) {
    orderedFields.push({
      key: k,
      label: extractTimestampOrder(k) !== null ? 'অতিরিক্ত তথ্য' : k,
      value: v.trim(),
    });
  }

  return { service, orderedFields, usedStandardKeys };
}

/**
 * Formats all submitted fields of an order in serial order for one-tap clipboard copy.
 */
export function buildOrderCopyText(
  order: NidOrderRequest,
  orderedFields: OrderedOrderField[],
  usedStandardKeys: Set<string>
): string {
  const lines: string[] = [`সেবা: ${order.serviceTitle}`];

  if (order.nidNumber && order.nidNumber !== 'N/A' && !usedStandardKeys.has('nidNumber')) {
    lines.push(`NID: ${order.nidNumber}`);
  }
  if (order.name && !usedStandardKeys.has('name')) {
    lines.push(`নাম: ${order.name}`);
  }
  if (order.dateOfBirth && order.dateOfBirth !== 'N/A' && !usedStandardKeys.has('dateOfBirth')) {
    lines.push(`জন্ম তারিখ: ${order.dateOfBirth}`);
  }
  if (order.district && !usedStandardKeys.has('district') && !usedStandardKeys.has('upazila')) {
    lines.push(`এলাকা: ${order.upazila ? `${order.upazila}, ` : ''}${order.district}`);
  }

  for (const field of orderedFields) {
    const prefix = field.serial !== undefined ? `${field.serial}. ` : '';
    lines.push(`${prefix}${field.label}: ${field.value}`);
  }

  return lines.join('\n');
}
