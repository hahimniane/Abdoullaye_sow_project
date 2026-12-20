import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import * as customerShipping from "./customer-shipping.ts";
import { translateValue } from "./french-dom.ts";
import {
  barrelPickupFee,
  barrelPickupPricingFromData,
  barrelShipmentEstimate,
  barrelShippingEstimate,
  barrelDestinationCountries,
  barrelProvidersForCountry,
  buildBarrelShipmentPayload,
  buildFreightSettlementPayload,
  buildFreightShipmentPayload,
  buildTransportRequestPayload,
  freightProvidersForMode,
  freightShippingEstimate,
  freightSettlementIsPayable,
  localDateTimeInputValue,
  nycBoroughFromAddress,
  pickupDetailsAreComplete,
  shippingProviderRate,
  shippingCountryDisplayName,
} from "./customer-shipping.ts";

const disclosure = {
  accepted: true,
  version: "marketplace-provider-responsibility-v1",
  locale: "en",
} as const;
type DisclosureFixture = typeof disclosure;

type BarrelOrderLineInput = {
  destinationCountryId: string;
  businessId: string;
  receiverName: string;
  receiverPhone: string;
  quantity: number;
  pickup?: {
    requested: boolean;
    address: string;
    borough: string;
    dateTime?: string;
  };
};

const barrelOrderApi = customerShipping as typeof customerShipping & {
  barrelOrderAllowsDifferentPickupDetails: (
    lines: ReadonlyArray<{ quantity: number }>,
  ) => boolean;
  barrelOrderPickupDetailsAreComplete: (fields: {
    lines: ReadonlyArray<{ pickup?: BarrelOrderLineInput["pickup"] }>;
    sharedPickup?: BarrelOrderLineInput["pickup"];
    useDifferentPickupDetails: boolean;
    now?: number;
  }) => boolean;
  barrelOrderTotals: (fields: {
    lines: Array<{
      unitShippingFee: number;
      quantity: number;
      pickupFee: number;
    }>;
    sharedPickupFee: number;
    useDifferentPickupDetails: boolean;
  }) => {
    shippingFee: number;
    pickupFee: number;
    total: number;
    totalBarrels: number;
    lineCount: number;
  };
  buildBarrelOrderPayload: (
    fields: {
      senderName: string;
      lines: BarrelOrderLineInput[];
      sharedPickup?: {
        requested: boolean;
        address: string;
        borough: string;
        dateTime?: string;
      };
      useDifferentPickupDetails: boolean;
      useWalletBalance: boolean;
    },
    disclosure: DisclosureFixture,
  ) => Record<string, unknown>;
};

test("barrel payload matches the mobile callable and omits pickup details when disabled", () => {
  assert.deepEqual(
    buildBarrelShipmentPayload(
      {
        senderName: " Sender ",
        receiverName: " Receiver ",
        receiverPhone: " +224620000000 ",
        destinationCountryId: "gn",
        businessId: "business-1",
        quantity: 2,
        pickup: {
          requested: false,
          address: "ignored",
          borough: "ignored",
        },
      },
      disclosure,
    ),
    {
      senderName: "Sender",
      receiverName: "Receiver",
      receiverPhone: "+224620000000",
      destinationCountryId: "gn",
      businessId: "business-1",
      quantity: 2,
      pickupRequested: false,
      marketplaceDisclosure: disclosure,
    },
  );
});

test("barrel payload preserves an arbitrary pickup address without inventing a pricing zone", () => {
  assert.deepEqual(
    buildBarrelShipmentPayload(
      {
        senderName: " Sender ",
        receiverName: " Receiver ",
        receiverPhone: " +224620000000 ",
        destinationCountryId: "gn",
        businessId: "business-1",
        quantity: 1,
        pickup: {
          requested: true,
          address: " 500 Market Street, Newark, NJ 07105 ",
          borough: "",
          dateTime: "2030-01-02T15:00:00.000Z",
        },
      },
      disclosure,
    ),
    {
      senderName: "Sender",
      receiverName: "Receiver",
      receiverPhone: "+224620000000",
      destinationCountryId: "gn",
      businessId: "business-1",
      quantity: 1,
      pickupRequested: true,
      pickupAddress: "500 Market Street, Newark, NJ 07105",
      pickupBorough: "",
      pickupDateTime: "2030-01-02T15:00:00.000Z",
      marketplaceDisclosure: disclosure,
    },
  );
});

test("freight payload preserves the server-authoritative mode, weight, and pickup fields", () => {
  assert.deepEqual(
    buildFreightShipmentPayload(
      {
        senderName: "A",
        receiverName: "B",
        receiverPhone: "+12025550123",
        destinationCountryId: "sn",
        businessId: "business-2",
        mode: "sea",
        weightKg: 18.5,
        pickup: {
          requested: true,
          address: " 123 Main St ",
          borough: " Bronx ",
          dateTime: "2030-01-02T15:00:00.000Z",
        },
      },
      disclosure,
    ),
    {
      senderName: "A",
      receiverName: "B",
      receiverPhone: "+12025550123",
      destinationCountryId: "sn",
      businessId: "business-2",
      mode: "sea",
      weightKg: 18.5,
      pickupRequested: true,
      pickupAddress: "123 Main St",
      pickupBorough: "Bronx",
      pickupDateTime: "2030-01-02T15:00:00.000Z",
      marketplaceDisclosure: disclosure,
    },
  );
});

test("pay-on-arrival travels only when chosen, and pay-now stays silent", () => {
  // Silence means "now" to the server - the same thing every client built
  // before this choice existed says. Sending paymentTiming: "now" would
  // make old and new bookings distinguishable for no reason.
  const base = {
    senderName: "A",
    receiverName: "B",
    receiverPhone: "+12025550123",
    destinationCountryId: "ca",
    businessId: "business-2",
    mode: "air" as const,
    weightKg: 5,
    pickup: {requested: false, address: "", borough: ""},
  };
  assert.equal(
    "paymentTiming" in buildFreightShipmentPayload(base, disclosure),
    false,
  );
  assert.equal(
    "paymentTiming" in
      buildFreightShipmentPayload(
        {...base, paymentTiming: "now"},
        disclosure,
      ),
    false,
  );
  assert.equal(
    buildFreightShipmentPayload(
      {...base, paymentTiming: "arrival"},
      disclosure,
    ).paymentTiming,
    "arrival",
  );
});

test("destination delivery travels with its address, or not at all", () => {
  const base = {
    senderName: "A",
    receiverName: "B",
    receiverPhone: "+12025550123",
    destinationCountryId: "gn",
    businessId: "business-2",
    mode: "air" as const,
    weightKg: 5,
    pickup: {requested: false, address: "", borough: ""},
  };
  // Silence means "the receiver collects it", which is what every business
  // does without opting in to anything.
  const collected = buildFreightShipmentPayload(base, disclosure);
  assert.equal("destinationDelivery" in collected, false);
  assert.equal("receiverAddress" in collected, false);

  // The server refuses a delivery with nowhere to take it, so the address is
  // sent with the choice rather than as a separate optional field.
  const delivered = buildFreightShipmentPayload(
    {
      ...base,
      destinationDelivery: true,
      receiverAddress: "  Kipé, behind the Total station, Conakry  ",
    },
    disclosure,
  );
  assert.equal(delivered.destinationDelivery, true);
  assert.equal(
    delivered.receiverAddress,
    "Kipé, behind the Total station, Conakry",
  );
  // The fee is never client-supplied: the server re-prices it from the
  // business document, so a payload carrying one would be ignored at best.
  assert.equal("destinationDeliveryFee" in delivered, false);
});

test("the freight payload never carries what a parcel is worth", () => {
  // A sender's own valuation priced nothing and promised nothing, and asking
  // for it made the honest customer subsidise the optimistic one.
  const payload = buildFreightShipmentPayload(
    {
      senderName: "A",
      receiverName: "B",
      receiverPhone: "+12025550123",
      destinationCountryId: "gn",
      businessId: "business-2",
      mode: "air",
      weightKg: 5,
      itemCategoryId: "electronics",
      itemId: "iphone",
      pickup: {requested: false, address: "", borough: ""},
    } as Parameters<typeof buildFreightShipmentPayload>[0] &
      Record<string, unknown>,
    disclosure,
  );
  assert.equal("declaredValue" in payload, false);
  assert.equal("coverageFee" in payload, false);
  // What the item is, on the other hand, is the whole input: the business's
  // own published payback for that row is what a lost parcel pays.
  assert.equal(payload.itemId, "iphone");
  assert.equal(payload.itemCategoryId, "electronics");
});

test("transport and settlement builders use the exact callable keys", () => {
  assert.deepEqual(
    buildTransportRequestPayload({
      businessId: "b1",
      destinationCountryId: "ci",
      destinationCountryName: "Côte d’Ivoire",
      ownerName: " Mariama ",
      carMake: "Toyota",
      carModel: "RAV4",
      carYear: "2022",
      customerPhone: "+16465550123",
      vinNumber: "",
      pickupAddress: "",
      notes: "",
      preferredDate: "2030-05-05T12:00:00.000Z",
    }),
    {
      businessId: "b1",
      destinationCountryId: "ci",
      destinationCountryName: "Côte d’Ivoire",
      ownerName: "Mariama",
      carMake: "Toyota",
      carModel: "RAV4",
      carYear: "2022",
      customerPhone: "+16465550123",
      vinNumber: "",
      pickupAddress: "",
      notes: "",
      preferredDate: "2030-05-05T12:00:00.000Z",
    },
  );
  assert.deepEqual(buildFreightSettlementPayload(" freight-1 ", disclosure), {
    shipmentId: "freight-1",
    marketplaceDisclosure: disclosure,
  });
});

test("only a positive verified freight balance is payable", () => {
  assert.equal(
    freightSettlementIsPayable({
      priceSettlementStatus: "balance_due",
      balanceDueCents: 2500,
    }),
    true,
  );
  assert.equal(
    freightSettlementIsPayable({
      priceSettlementStatus: "awaiting_weight",
      balanceDueCents: 2500,
    }),
    false,
  );
  assert.equal(
    freightSettlementIsPayable({
      priceSettlementStatus: "balance_due",
      balanceDueCents: 0,
    }),
    false,
  );
});

test("selected barrel providers expose their own rate and quantity estimate", () => {
  const first = {
    barrelShippingPrice: 125,
    serviceAvailability: { barrelShipping: true },
  };
  const second = {
    barrelShippingPrice: 175,
    serviceAvailability: { barrelShipping: true },
  };

  assert.deepEqual(barrelShippingEstimate(first, 2), {
    rate: 125,
    quantity: 2,
    subtotal: 250,
  });
  assert.deepEqual(barrelShippingEstimate(second, 2), {
    rate: 175,
    quantity: 2,
    subtotal: 350,
  });
  assert.equal(
    shippingProviderRate(
      {
        barrelShippingPrice: 125,
        serviceAvailability: { barrelShipping: false },
      },
      "barrel",
    ),
    null,
  );
});

test("barrel flow presents unique countries before providers for that country", () => {
  const options = [
    {
      id: "gn-b",
      businessId: "b",
      businessName: "Zulu Shipping",
      enabledServices: ["barrelShipping"],
      businessStatus: "approved",
      country: {
        id: "gn",
        code: "GN",
        name: "Guinea",
        isActive: true,
        barrelShippingPrice: 80,
      },
    },
    {
      id: "sl-a",
      businessId: "a",
      businessName: "Sierra Cargo",
      enabledServices: ["barrelShipping"],
      businessStatus: "approved",
      country: {
        id: "sl",
        code: "SL",
        name: "Sierra Leone",
        isActive: true,
        barrelShippingPrice: 95,
      },
    },
    {
      id: "gn-a",
      businessId: "a",
      businessName: "Alpha Cargo",
      enabledServices: ["barrelShipping"],
      businessStatus: "approved",
      country: {
        id: "gn",
        code: "GN",
        name: "Guinea",
        isActive: true,
        barrelShippingPrice: 75,
      },
    },
    {
      id: "gm-freight",
      businessId: "freight",
      businessName: "Freight only",
      enabledServices: ["freight"],
      businessStatus: "approved",
      country: {
        id: "gm",
        code: "GM",
        name: "Gambia",
        isActive: true,
        barrelShippingPrice: 0,
        freightAirPricePerKg: 5,
      },
    },
  ];

  assert.deepEqual(
    barrelDestinationCountries(options).map((country) => country.id),
    ["gn", "sl"],
  );
  assert.deepEqual(
    barrelProvidersForCountry(options, "gn").map(
      (option) => option.businessName,
    ),
    ["Alpha Cargo", "Zulu Shipping"],
  );
});

test("stale cross-service prices never expose a business for a disabled service", () => {
  const options = [
    {
      id: "barrel-only-algeria",
      businessId: "barrel-only",
      businessName: "Barrel only",
      enabledServices: ["barrelShipping"],
      businessStatus: "approved",
      country: {
        id: "dz",
        code: "DZ",
        name: "Algeria",
        isActive: true,
        barrelShippingPrice: 120,
        freightAirPricePerKg: 12,
        serviceAvailability: {
          barrelShipping: true,
          freightAir: true,
        },
      },
    },
    {
      id: "freight-only-guinea",
      businessId: "freight-only",
      businessName: "Freight only",
      enabledServices: ["freight"],
      businessStatus: "approved",
      country: {
        id: "gn",
        code: "GN",
        name: "Guinea",
        isActive: true,
        barrelShippingPrice: 95,
        freightAirPricePerKg: 8,
        serviceAvailability: {
          barrelShipping: true,
          freightAir: true,
        },
      },
    },
    {
      id: "shared-only-sierra-leone",
      businessId: "shared-only",
      businessName: "Shared barrels only",
      enabledServices: ["sharedBarrels"],
      businessStatus: "approved",
      country: {
        id: "sl",
        code: "SL",
        name: "Sierra Leone",
        isActive: true,
        barrelShippingPrice: 90,
        serviceAvailability: { barrelShipping: true },
      },
    },
    {
      id: "unapproved-freight",
      businessId: "unapproved",
      businessName: "Unapproved freight",
      enabledServices: ["freight"],
      businessStatus: "pending",
      country: {
        id: "gm",
        code: "GM",
        name: "Gambia",
        isActive: true,
        freightAirPricePerKg: 6,
        serviceAvailability: { freightAir: true },
      },
    },
  ];

  assert.deepEqual(
    barrelDestinationCountries(options).map((country) => country.id),
    ["dz"],
  );
  assert.deepEqual(
    freightProvidersForMode(options, "air").map((option) => option.businessId),
    ["freight-only"],
  );
});

test("pickup details accept any nonempty address with a future appointment", () => {
  const now = new Date("2030-01-01T12:00:00.000Z").getTime();
  assert.equal(
    pickupDetailsAreComplete(
      {
        requested: true,
        address: "500 Market Street, Newark, NJ 07105",
        borough: "",
        dateTime: "2030-01-02T12:00:00.000Z",
      },
      now,
    ),
    true,
  );
  assert.equal(
    pickupDetailsAreComplete(
      {
        requested: true,
        address: "500 Market Street, Newark, NJ 07105",
        borough: "",
        dateTime: "2030-01-02T12:00:00.000Z",
      },
      now,
    ),
    true,
  );
  assert.equal(
    pickupDetailsAreComplete(
      {
        requested: true,
        address: "123 Main St, Queens, NY 11375",
        borough: "Queens",
        dateTime: "2029-12-31T12:00:00.000Z",
      },
      now,
    ),
    false,
  );
  assert.equal(
    pickupDetailsAreComplete(
      {
        requested: true,
        address: "",
        borough: "Bronx",
        dateTime: "2030-01-02T12:00:00.000Z",
      },
      now,
    ),
    false,
  );
});

test("barrel pickup matches mobile borough detection and live fee fallbacks", () => {
  assert.equal(nycBoroughFromAddress("bronx new york"), "Bronx");
  assert.equal(nycBoroughFromAddress("3184 Webster Ave, NY 10467"), "Bronx");
  assert.equal(nycBoroughFromAddress("Main Street, Flushing, NY"), "Queens");
  assert.equal(nycBoroughFromAddress("123 Main Street, Albany, NY"), null);

  const pricing = barrelPickupPricingFromData({
    officeAddress: "42 Test Ave, Bronx, NY",
    boroughPrices: { Bronx: 55, Queens: 95, Brooklyn: -1 },
  });
  assert.equal(pricing.officeAddress, "42 Test Ave, Bronx, NY");
  assert.equal(barrelPickupFee(pricing, "Bronx"), 55);
  assert.equal(barrelPickupFee(pricing, "Queens"), 95);
  assert.equal(barrelPickupFee(pricing, "Brooklyn"), 108);
  assert.equal(barrelPickupFee(pricing, "Albany"), null);

  const legacyPricing = barrelPickupPricingFromData({
    basePickupFee: 20,
    perMileFee: 4,
    minimumPickupFee: 35,
    boroughMiles: { Bronx: 5, Brooklyn: 22 },
  });
  assert.equal(barrelPickupFee(legacyPricing, "Bronx"), 40);
  assert.equal(barrelPickupFee(legacyPricing, "Brooklyn"), 108);
});

test("barrel pickup is charged once per shipment and is required for a pickup total", () => {
  const country = {
    id: "gn",
    name: "Guinea",
    barrelShippingPrice: 120,
  };
  const pricing = barrelPickupPricingFromData({
    boroughPrices: { Bronx: 40 },
  });
  assert.deepEqual(
    barrelShipmentEstimate({
      country,
      pickupBorough: "Bronx",
      pickupPricing: pricing,
      pickupRequested: true,
      quantity: 2,
    }),
    {
      rate: 120,
      quantity: 2,
      subtotal: 240,
      pickupFee: 40,
      total: 280,
    },
  );
  assert.equal(
    barrelShipmentEstimate({
      country,
      pickupBorough: "Bronx",
      pickupPricing: null,
      pickupRequested: true,
      quantity: 2,
    })?.total,
    null,
  );
  assert.equal(
    barrelShipmentEstimate({
      country,
      pickupBorough: "",
      pickupPricing: pricing,
      pickupRequested: false,
      quantity: 2,
    })?.total,
    240,
  );
});

test("barrel order totals preserve independent line quantities and pickup scope", () => {
  const lines = [
    { unitShippingFee: 225, quantity: 1, pickupFee: 108 },
    { unitShippingFee: 300, quantity: 2, pickupFee: 40 },
  ];

  assert.deepEqual(
    barrelOrderApi.barrelOrderTotals({
      lines,
      sharedPickupFee: 108,
      useDifferentPickupDetails: false,
    }),
    {
      shippingFee: 825,
      pickupFee: 216,
      total: 1041,
      totalBarrels: 3,
      lineCount: 2,
    },
  );
  assert.deepEqual(
    barrelOrderApi.barrelOrderTotals({
      lines,
      sharedPickupFee: 108,
      useDifferentPickupDetails: true,
    }),
    {
      shippingFee: 825,
      pickupFee: 148,
      total: 973,
      totalBarrels: 3,
      lineCount: 2,
    },
  );
  assert.deepEqual(
    barrelOrderApi.barrelOrderTotals({
      lines: [{ unitShippingFee: 225, quantity: 3, pickupFee: 108 }],
      sharedPickupFee: 108,
      useDifferentPickupDetails: false,
    }),
    {
      shippingFee: 675,
      pickupFee: 108,
      total: 783,
      totalBarrels: 3,
      lineCount: 1,
    },
  );
});

test("different pickup details require multiple independent destination lines", () => {
  assert.equal(
    barrelOrderApi.barrelOrderAllowsDifferentPickupDetails([
      { quantity: 2 },
    ]),
    false,
  );
  assert.equal(
    barrelOrderApi.barrelOrderAllowsDifferentPickupDetails([
      { quantity: 1 },
      { quantity: 1 },
    ]),
    true,
  );
});

test("different pickup mode requires a complete override for every line", () => {
  const now = new Date("2030-01-01T12:00:00.000Z").getTime();
  const pickup = {
    requested: true,
    address: "500 Market Street, Newark, NJ 07105",
    borough: "",
    dateTime: "2030-01-02T12:00:00.000Z",
  };
  assert.equal(
    barrelOrderApi.barrelOrderPickupDetailsAreComplete({
      lines: [{ pickup }, {}],
      useDifferentPickupDetails: true,
      now,
    }),
    false,
  );
  assert.equal(
    barrelOrderApi.barrelOrderPickupDetailsAreComplete({
      lines: [
        { pickup },
        {
          pickup: {
            requested: false,
            address: "Bronx Test Office",
            borough: "Office drop-off",
          },
        },
      ],
      useDifferentPickupDetails: true,
      now,
    }),
    true,
  );
  assert.equal(
    barrelOrderApi.barrelOrderPickupDetailsAreComplete({
      lines: [{}, {}],
      sharedPickup: pickup,
      useDifferentPickupDetails: false,
      now,
    }),
    true,
  );
});

test("shared pickup stays top-level while every destination remains an independent order line", () => {
  assert.deepEqual(
    barrelOrderApi.buildBarrelOrderPayload(
      {
        senderName: " Multi-line Sender ",
        lines: [
          {
            destinationCountryId: "gn",
            businessId: "business-guinea",
            receiverName: " Guinea Receiver ",
            receiverPhone: " +224620000010 ",
            quantity: 1,
          },
          {
            destinationCountryId: "gh",
            businessId: "business-ghana",
            receiverName: " Ghana Receiver ",
            receiverPhone: " +233201234567 ",
            quantity: 2,
          },
        ],
        sharedPickup: {
          requested: true,
          address: " 500 Market Street, Newark, NJ 07105 ",
          borough: "",
          dateTime: "2030-01-02T15:00:00.000Z",
        },
        useDifferentPickupDetails: false,
      },
      disclosure,
    ),
    {
      senderName: "Multi-line Sender",
      lines: [
        {
          destinationCountryId: "gn",
          businessId: "business-guinea",
          receiverName: "Guinea Receiver",
          receiverPhone: "+224620000010",
          quantity: 1,
        },
        {
          destinationCountryId: "gh",
          businessId: "business-ghana",
          receiverName: "Ghana Receiver",
          receiverPhone: "+233201234567",
          quantity: 2,
        },
      ],
      pickupRequested: true,
      pickupAddress: "500 Market Street, Newark, NJ 07105",
      pickupBorough: "",
      pickupDateTime: "2030-01-02T15:00:00.000Z",
      marketplaceDisclosure: disclosure,
    },
  );
});

test("different pickup details serialize per line without shared pickup keys", () => {
  assert.deepEqual(
    barrelOrderApi.buildBarrelOrderPayload(
      {
        senderName: "Multi-line Sender",
        lines: [
          {
            destinationCountryId: "gn",
            businessId: "business-guinea",
            receiverName: "Guinea Receiver",
            receiverPhone: "+224620000010",
            quantity: 1,
            pickup: {
              requested: true,
              address: "500 Market Street, Newark, NJ 07105",
              borough: "",
              dateTime: "2030-01-02T15:00:00.000Z",
            },
          },
          {
            destinationCountryId: "gh",
            businessId: "business-ghana",
            receiverName: "Ghana Receiver",
            receiverPhone: "+233201234567",
            quantity: 2,
            pickup: {
              requested: false,
              address: "Bronx Test Office",
              borough: "Office drop-off",
            },
          },
        ],
        useDifferentPickupDetails: true,
      },
      disclosure,
    ),
    {
      senderName: "Multi-line Sender",
      lines: [
        {
          destinationCountryId: "gn",
          businessId: "business-guinea",
          receiverName: "Guinea Receiver",
          receiverPhone: "+224620000010",
          quantity: 1,
          pickupRequested: true,
          pickupAddress: "500 Market Street, Newark, NJ 07105",
          pickupBorough: "",
          pickupDateTime: "2030-01-02T15:00:00.000Z",
        },
        {
          destinationCountryId: "gh",
          businessId: "business-ghana",
          receiverName: "Ghana Receiver",
          receiverPhone: "+233201234567",
          quantity: 2,
          pickupRequested: false,
          pickupAddress: "Bronx Test Office",
          pickupBorough: "Office drop-off",
        },
      ],
      marketplaceDisclosure: disclosure,
    },
  );
});

test("pickup datetime minimum uses local wall-clock time", () => {
  const date = new Date(2030, 0, 2, 15, 45);
  assert.equal(localDateTimeInputValue(date), "2030-01-02T15:45");
});

test("dynamic pickup office and pending-total copy translates completely", () => {
  assert.equal(translateValue("Drop off at", "fr"), "Déposer à");
  assert.equal(
    translateValue("Bring the barrel to", "fr"),
    "Apportez le baril à",
  );
  assert.equal(
    translateValue("Drop off at the business office", "fr"),
    "Déposer au bureau de l’entreprise",
  );
  assert.equal(
    translateValue(
      "Enter a pickup address to see the complete total.",
      "fr",
    ),
    "Saisissez une adresse de collecte pour voir le total complet.",
  );
  assert.equal(
    translateValue("3 barrels · 2 destination shipments", "fr"),
    "3 barils · 2 expéditions de destination",
  );
  assert.equal(
    translateValue("1 barrel · 1 destination shipment", "fr"),
    "1 baril · 1 expédition de destination",
  );
  assert.equal(
    translateValue("Service area: Newark · Pickup fee: $42.00", "fr"),
    "Zone desservie: Newark · Frais de collecte: $42.00",
  );
});

test("shipping countries render from their ISO code in both languages", () => {
  assert.equal(
    shippingCountryDisplayName({ code: "GN", name: "Guinea" }, "en"),
    "Guinea",
  );
  assert.equal(
    shippingCountryDisplayName({ code: "GN", name: "Guinea" }, "fr"),
    "Guinée",
  );
  assert.equal(
    shippingCountryDisplayName({ name: "Legacy destination" }, "fr"),
    "Legacy destination",
  );
});

test("selected freight providers expose mode-specific rates and estimates", () => {
  const country = {
    freightAirPricePerKg: 8.5,
    freightSeaPricePerKg: 3.25,
    serviceAvailability: { freightAir: true, freightSea: true },
  };

  assert.deepEqual(
    freightShippingEstimate({
      country,
      mode: "air",
      pickupRequested: false,
      weightKg: 10,
    }),
    {
      rate: 8.5,
      weightKg: 10,
      subtotal: 85,
      pickupFee: 0,
      pickupPending: false,
      total: 85,
    },
  );
  assert.deepEqual(
    freightShippingEstimate({
      country,
      mode: "sea",
      pickupQuote: 20,
      pickupRequested: true,
      weightKg: 10,
    }),
    {
      rate: 3.25,
      weightKg: 10,
      subtotal: 32.5,
      pickupFee: 20,
      pickupPending: false,
      total: 52.5,
    },
  );
});

test("shipping estimates never present unavailable or pending prices as zero", () => {
  assert.equal(
    shippingProviderRate({ freightAirPricePerKg: 0 }, "freight", "air"),
    null,
  );
  assert.equal(
    shippingProviderRate(
      {
        freightSeaPricePerKg: Number.POSITIVE_INFINITY,
      },
      "freight",
      "sea",
    ),
    null,
  );
  assert.equal(barrelShippingEstimate({ barrelShippingPrice: -5 }, 1), null);
  assert.equal(
    freightShippingEstimate({
      country: { freightAirPricePerKg: 7 },
      mode: "air",
      pickupRequested: false,
      weightKg: Number.NaN,
    }),
    null,
  );
  assert.deepEqual(
    freightShippingEstimate({
      country: { freightAirPricePerKg: 7 },
      mode: "air",
      pickupRequested: true,
      weightKg: 2,
    }),
    {
      rate: 7,
      weightKg: 2,
      subtotal: 14,
      pickupFee: null,
      pickupPending: true,
      total: null,
    },
  );
});

test("shipping UI uses the canonical server option, quote, request, and checkout rails", () => {
  const source = readFileSync(
    new URL("../components/customer-shipping-services.tsx", import.meta.url),
    "utf8",
  );
  [
    "listActiveBarrelDestinationOptions",
    "quoteFreightPickup",
    "listTransportBusinessOptions",
    "createTransportRequest",
  ].forEach((callable) => assert.match(source, new RegExp(`"${callable}"`)));
  // Address entry is the shared StructuredAddressFields component, which
  // wraps AddressAutocomplete (also used on its own by the business console)
  // and splits the chosen suggestion across named fields.
  assert.match(source, /<StructuredAddressFields/);
  assert.match(
    source,
    /import\s*\{[\s\S]*StructuredAddressFields[\s\S]*\}\s*from\s*"@\/components\/address-autocomplete"/,
  );
  assert.doesNotMatch(source, /<AddressAutocomplete/);
  const addressAutocompleteSource = readFileSync(
    new URL("../components/address-autocomplete.tsx", import.meta.url),
    "utf8",
  );
  assert.match(addressAutocompleteSource, /"suggestPickupAddresses"/);
  assert.match(addressAutocompleteSource, /suggestPickupAddresses[\s\S]*placeId/);
  assert.match(source, /startCheckout\(\s*"barrelShipment"/);
  assert.match(source, /startCheckout\(\s*"barrelOrder"/);
  assert.match(source, /startCheckout\(\s*"freightShipment"/);
  assert.match(source, /startCheckout\(\s*"freightSettlement"/);
  assert.match(source, /<DestinationPicker/);
  assert.match(source, /<ShippingPriceSummary/);
  assert.match(source, /id="freight-receiver-phone"/);
  assert.equal(
    source.match(/const phoneValidation = validateReceiverPhone/g)?.length,
    3,
  );
  assert.match(source, /Price provided after review/);
  assert.doesNotMatch(source, /unit_amount|price_data|estimatedTotal:/);
});

test("pickup address entry automatically exposes an accessible searchable suggestion list", () => {
  const source = readFileSync(
    new URL("../components/address-autocomplete.tsx", import.meta.url),
    "utf8",
  );
  const styles = readFileSync(
    new URL("../app/globals.css", import.meta.url),
    "utf8",
  );
  assert.match(source, /"suggestPickupAddresses"/);
  assert.match(source, /suggestPickupAddresses[\s\S]*placeId/);
  assert.match(source, /aria-autocomplete="list"/);
  assert.match(source, /role="combobox"/);
  assert.match(source, /role="listbox"/);
  assert.match(source, /event\.key === "ArrowDown"/);
  assert.match(source, /event\.key === "Enter"/);
  assert.match(source, /event\.key === "Escape"/);
  assert.match(source, /Enter the address yourself/);
  assert.match(source, /No suggestions right now\. You can type the address\./);
  assert.match(styles, /\.customer-barrel-stage > label\s*\{[\s\S]*display: grid/);
  assert.match(
    styles,
    /\.customer-barrel-stage\s*>\s*label\s*>\s*input:not\(\[type="checkbox"\]\):not\(\[type="radio"\]\)\s*\{[\s\S]*background: var\(--paper-soft\)[\s\S]*border: 1px solid var\(--rule-strong, #c8c8c8\)[\s\S]*min-height: 50px/,
  );
  assert.match(
    styles,
    /\.customer-searchable-control\s*\{[\s\S]*background: var\(--paper-soft\)[\s\S]*border: 1px solid var\(--rule-strong, #c8c8c8\)/,
  );
  for (const token of ["--brand-deep", "--brand-mist", "--rule-strong"]) {
    assert.match(
      styles,
      new RegExp(`${token}:\\s*[^;]+;`),
      `${token} must be defined so the live form does not lose its borders or fills`,
    );
  }
});

test("the retired wallet is offered nowhere in the shipping flows", () => {
  // The platform no longer holds customer money (docs/PLAN-2026-08-backlog.md
  // #3), so no flow may offer to spend a balance or send the old flag.
  const source = readFileSync(
    new URL("../components/customer-shipping-services.tsx", import.meta.url),
    "utf8",
  );
  const styles = readFileSync(
    new URL("../app/globals.css", import.meta.url),
    "utf8",
  );

  assert.doesNotMatch(source, /useWalletBalance/);
  assert.doesNotMatch(source, /wallet balance/i);

  // The shared choice-row styling still has to hold up for the checkboxes
  // that remain (the marketplace disclosure).
  assert.doesNotMatch(
    styles,
    /\.customer-barrel-stage\s*>\s*label input\s*\{/,
  );
  assert.match(
    styles,
    /\.customer-choice-row > input\s*\{[\s\S]*height: 18px;[\s\S]*min-height: 0;[\s\S]*width: 18px;/,
  );
});

test("one unavailable shipping service does not hide the other service options", () => {
  const source = readFileSync(
    new URL("../components/customer-shipping-services.tsx", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(
    source,
    /Promise\.all\(\s*\[\s*callFunction<[\s\S]*listActiveBarrelDestinationOptions[\s\S]*listTransportBusinessOptions/,
  );
  assert.match(source, /async function loadDestinationOptions\(\)/);
  assert.match(source, /async function loadTransportOptions\(\)/);
  assert.match(source, /setDestinationOptionsError\(/);
  assert.match(source, /setTransportOptionsError\(/);
  assert.match(source, /actionLabel="Retry"/);
});

test("barrel UI reveals personal details only after country and provider selection", () => {
  const source = readFileSync(
    new URL("../components/customer-shipping-services.tsx", import.meta.url),
    "utf8",
  );
  const countryStage = source.indexOf("Where are you sending the barrel?");
  const providerStage = source.indexOf("Approved businesses shipping to");
  const detailsStage = source.indexOf("Tell us who is sending and receiving.");
  const senderField = source.indexOf("Sender name", detailsStage);

  assert.ok(countryStage > 0);
  assert.ok(providerStage > countryStage);
  assert.ok(detailsStage > providerStage);
  assert.ok(senderField > detailsStage);
  assert.match(
    source,
    /\{selectedCountry && \([\s\S]*\{destination && \(/,
  );
  assert.match(source, /type="radio"/);
  assert.match(source, /initialCountryCode=\{selectedCountry\?\.code \|\| "US"\}/);
  assert.match(source, /This receiver uses a WhatsApp number from another country/);
});

test("freight keeps mode recovery visible and reconciles destination and provider separately", () => {
  const source = readFileSync(
    new URL("../components/customer-shipping-services.tsx", import.meta.url),
    "utf8",
  );
  const freightStart = source.indexOf("function FreightShipmentForm");
  const freightEnd = source.indexOf("function FreightSettlements", freightStart);
  const freightSource = source.slice(freightStart, freightEnd);

  assert.match(
    freightSource,
    /<fieldset className="customer-segmented">[\s\S]*\{availableOptions\.length === 0 \?/,
  );
  assert.match(
    freightSource,
    /!countries\.some\(\(country\) => country\.id === destinationCountryId\)/,
  );
  assert.match(
    freightSource,
    /!providerOptions\.some\(\(option\) => option\.id === destinationOptionId\)/,
  );
  assert.match(
    freightSource,
    /That destination is not available for this freight mode\. Choose another destination\./,
  );
  assert.match(
    freightSource,
    /That business is not available for this freight mode\. Choose another business\./,
  );
  assert.equal(
    translateValue(
      "That destination is not available for this freight mode. Choose another destination.",
      "fr",
    ),
    "Cette destination n’est pas disponible pour ce mode de fret. Choisissez une autre destination.",
  );
});

test("freight places the different-country WhatsApp choice directly after the phone field", () => {
  const source = readFileSync(
    new URL("../components/customer-shipping-services.tsx", import.meta.url),
    "utf8",
  );
  const freightStart = source.indexOf("function FreightShipmentForm");
  const freightEnd = source.indexOf("function FreightSettlements", freightStart);
  const freightSource = source.slice(freightStart, freightEnd);
  const phone = freightSource.indexOf('id="freight-receiver-phone"');
  const whatsapp = freightSource.indexOf(
    "This receiver uses a WhatsApp number from another country",
  );
  const weight = freightSource.indexOf("Estimated weight (kg)");

  assert.ok(phone > 0);
  assert.ok(whatsapp > phone);
  assert.ok(weight > whatsapp);
});
