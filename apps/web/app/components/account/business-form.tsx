import { BUSINESS_TYPE_LABELS, BUSINESS_TYPES, type Business } from '@app/contracts';
import { Select, TextInput } from '~/components/ui/field';
import type { FormKit } from '~/components/ui/form';
import { phoneForInput } from '~/lib/format';

/** The label of each field, for the form and for the list of problems above it. */
export const BUSINESS_LABELS: Record<string, string> = {
  legalName: 'Registered name of the business',
  tradeName: 'Trading name',
  businessType: 'Kind of organisation',
  gstin: 'GSTIN',
  contactPhone: 'Contact mobile number',
};

const label = (name: string): string => BUSINESS_LABELS[name] ?? name;

/** What the form starts with when it corrects an application that was already sent. */
export function businessValues(business: Business): Record<string, string> {
  return {
    legalName: business.legalName,
    tradeName: business.tradeName ?? '',
    businessType: business.businessType,
    gstin: business.gstin ?? '',
    contactPhone: phoneForInput(business.contactPhone),
  };
}

/** The fields of a business application, for applying and for correcting alike. */
export function BusinessFields({ kit }: { kit: FormKit }) {
  return (
    <>
      <TextInput
        label={label('legalName')}
        hint="As it appears on the GST certificate or other registration."
        autoComplete="organization"
        {...kit.field('legalName')}
      />
      <TextInput
        label={label('tradeName')}
        hint="Only if the business trades under a different name."
        optional
        {...kit.field('tradeName')}
      />
      <Select label={label('businessType')} {...kit.field('businessType')}>
        <option value="">Choose the kind of organisation</option>
        {BUSINESS_TYPES.map((type) => (
          <option key={type} value={type}>
            {BUSINESS_TYPE_LABELS[type]}
          </option>
        ))}
      </Select>
      <TextInput
        label={label('gstin')}
        hint="15 characters, exactly as on the certificate. Leave empty if the business is not registered for GST."
        optional
        autoCapitalize="characters"
        spellCheck={false}
        maxLength={20}
        {...kit.field('gstin')}
      />
      <TextInput
        label={label('contactPhone')}
        hint="Ten digits. We may call this number while checking the application."
        type="tel"
        inputMode="tel"
        autoComplete="tel-national"
        {...kit.field('contactPhone')}
      />
    </>
  );
}
