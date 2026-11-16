import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { IntlProvider } from "react-intl";

import { type Party } from "./api";
import { ZonosAddressFields } from "./ZonosDraftPage";

const meta: Meta<typeof ZonosAddressFields> = {
  title: "Orders/Zonos/Address",
  component: ZonosAddressFields,
};

export default meta;
type Story = StoryObj<typeof ZonosAddressFields>;

const EmptyAddress = (): JSX.Element => {
  const [value, setValue] = useState<Party>({
    firstName: "",
    lastName: "",
    companyName: "",
    email: "",
    phone: "",
    line1: "",
    line2: "",
    locality: "",
    administrativeAreaCode: "",
    postalCode: "",
    countryCode: "KZ",
  });

  return (
    <IntlProvider locale="ru">
      <ZonosAddressFields value={value} onChange={setValue} />
    </IntlProvider>
  );
};

export const Empty: Story = { render: () => <EmptyAddress /> };
