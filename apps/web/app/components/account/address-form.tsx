import { INDIAN_STATES, stateName, type Address } from '@app/contracts';
import { Checkbox, Select, TextInput } from '~/components/ui/field';
import type { FormKit } from '~/components/ui/form';
import { formatPhone, phoneForInput } from '~/lib/format';

/** The label of each field, for the form and for the list of problems above it. */
export const ADDRESS_LABELS: Record<string, string> = {
  label: 'Name for this address',
  fullName: 'Full name of the recipient',
  phone: 'Mobile number',
  line1: 'Building and street',
  line2: 'Area or locality',
  landmark: 'Landmark',
  city: 'City or town',
  state: 'State or union territory',
  pinCode: 'PIN code',
  isDefaultShipping: 'Default for deliveries',
  isDefaultBilling: 'Default for billing',
};

const label = (name: string): string => ADDRESS_LABELS[name] ?? name;

/** What an address form starts with when it edits a saved address. */
export function addressValues(address: Address): Record<string, string | boolean> {
  return {
    label: address.label ?? '',
    fullName: address.fullName,
    phone: phoneForInput(address.phone),
    line1: address.line1,
    line2: address.line2 ?? '',
    landmark: address.landmark ?? '',
    city: address.city,
    state: address.state,
    pinCode: address.pinCode,
    isDefaultShipping: address.isDefaultShipping,
    isDefaultBilling: address.isDefaultBilling,
  };
}

/** The fields of an address, for the "add" and the "change" form alike. */
export function AddressFields({ kit }: { kit: FormKit }) {
  return (
    <>
      <TextInput
        label={label('label')}
        hint='Your own name for it, such as "Home" or "Site office".'
        optional
        maxLength={40}
        {...kit.field('label')}
      />
      <TextInput label={label('fullName')} autoComplete="name" {...kit.field('fullName')} />
      <TextInput
        label={label('phone')}
        hint="Ten digits. The courier calls this number."
        type="tel"
        inputMode="tel"
        autoComplete="tel-national"
        {...kit.field('phone')}
      />
      <TextInput label={label('line1')} autoComplete="address-line1" {...kit.field('line1')} />
      <TextInput
        label={label('line2')}
        optional
        autoComplete="address-line2"
        {...kit.field('line2')}
      />
      <TextInput
        label={label('landmark')}
        hint="Something nearby that helps to find the place."
        optional
        {...kit.field('landmark')}
      />
      <div className="grid gap-5 sm:grid-cols-2">
        <TextInput label={label('city')} autoComplete="address-level2" {...kit.field('city')} />
        <TextInput
          label={label('pinCode')}
          hint="Six digits."
          inputMode="numeric"
          autoComplete="postal-code"
          maxLength={6}
          {...kit.field('pinCode')}
        />
      </div>
      <Select label={label('state')} autoComplete="address-level1" {...kit.field('state')}>
        <option value="">Choose a state</option>
        {INDIAN_STATES.map((state) => (
          <option key={state.code} value={state.code}>
            {state.name}
          </option>
        ))}
      </Select>
      <fieldset>
        <legend className="font-semibold">Use this address by default</legend>
        <Checkbox label="For deliveries" {...kit.check('isDefaultShipping')} />
        <Checkbox label="For billing" {...kit.check('isDefaultBilling')} />
      </fieldset>
    </>
  );
}

/** What an address needs in order to be written out: a saved one, or an order's copy of one. */
export type WrittenAddress = Pick<
  Address,
  'fullName' | 'line1' | 'line2' | 'landmark' | 'city' | 'state' | 'pinCode' | 'phone'
>;

/** An address, laid out the way it is written on a parcel. */
export function AddressBlock({ address }: { address: WrittenAddress }) {
  return (
    <address className="not-italic">
      <span className="font-semibold">{address.fullName}</span>
      <br />
      {address.line1}
      {address.line2 !== null ? (
        <>
          <br />
          {address.line2}
        </>
      ) : null}
      {address.landmark !== null ? (
        <>
          <br />
          Landmark: {address.landmark}
        </>
      ) : null}
      <br />
      {address.city}, {stateName(address.state)} {address.pinCode}
      <br />
      Phone: {formatPhone(address.phone)}
    </address>
  );
}
