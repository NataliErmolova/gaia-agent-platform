// TypeBox schemas. Names and fields follow zoommer-swagger.json (components.schemas.*). They validate
// requests, shape responses and generate /docs. Fields marked "[EXT]" are mock extensions not in Zoommer's
// contract; they are additive, so a client written against the real API still parses every response.

import { Type, type Static, type TSchema } from "typebox";
import { ORDER_STATUSES } from "../types.ts";

export const Nullable = <T extends TSchema>(t: T) => Type.Union([t, Type.Null()]);
const ext = (description: string) => ({ description: `[EXT] ${description}` });

// ---------- Common ----------

const baseFields = {
  httpStatusCode: Type.Integer(),
  userMessage: Nullable(Type.String()),
  developerMessage: Nullable(Type.String()),
  success: Type.Boolean(),
  errors: Type.Array(Type.String()),
};

export const BaseResponseModel = Type.Object(baseFields, { $id: "BaseResponseModel" });

export const ErrorResponse = Type.Object(
  {
    ...baseFields,
    error: Type.String(ext("Machine-readable error code, e.g. OUT_OF_STOCK, INVALID_SIGNATURE")),
    sku: Type.Optional(Type.String(ext("Barcode of the product that caused the error"))),
    productId: Type.Optional(Type.Union([Type.Integer(), Type.String()])),
    orderId: Type.Optional(Type.Integer()),
    available: Type.Optional(Type.Integer()),
    requested: Type.Optional(Type.Integer()),
    status: Type.Optional(Type.String()),
    expectedAmountGel: Type.Optional(Type.Number()),
  },
  { $id: "ErrorResponse", additionalProperties: true },
);

export const errorResponses = (...codes: number[]) =>
  Object.fromEntries(codes.map((c) => [c, Type.Ref("ErrorResponse")]));

// ---------- Catalog ----------

export const ProductSpecificationOrderedModel = Type.Object({
  id: Type.Integer(),
  specificationGroupId: Type.Integer(),
  specificationName: Type.String(),
  specificationMeaning: Type.String(),
  orderNo: Type.Integer(),
  isColor: Type.Boolean(),
  isInProductPage: Type.Boolean(),
  isMainSpecification: Type.Boolean(),
});

export const ProductSpecificationGroupModel = Type.Object({
  id: Type.Integer(),
  groupName: Type.String(),
  orderNo: Type.Integer(),
  specifications: Type.Array(ProductSpecificationOrderedModel),
});

export const MainProductSpecificationModel = Type.Object({
  id: Type.Integer(),
  specificationName: Type.String(),
  specificationMeaning: Type.String(),
  orderNo: Type.Integer(),
});

const LocalizedText = Type.Object({ ka: Type.String(), en: Type.String() });
const LocalizedSpec = Type.Object({ name: LocalizedText, value: LocalizedText });

export const ProductTranslations = Type.Object(
  {
    ka: Type.Object({ name: Type.String(), description: Type.String() }),
    en: Type.Object({ name: Type.String(), description: Type.String() }),
    specs: Type.Array(Type.Object({ group: LocalizedText, items: Type.Array(LocalizedSpec) })),
  },
  ext("Name, description and specifications in both Georgian and English"),
);

const productCoreFields = {
  id: Type.Integer(),
  name: Type.String(),
  barCode: Type.String(),
  price: Type.Number({ description: "Current price, GEL, VAT included" }),
  previousPrice: Nullable(Type.Number({ description: "Struck-through price when on sale, GEL" })),
  hasDiscount: Type.Boolean(),
  discountAmount: Type.Number(),
  discountPercent: Type.Number(),
  imageUrl: Type.String(),
  categoryId: Type.Integer(),
  categoryIds: Type.Array(Type.Integer()),
  categoryName: Type.String(),
  parentCategoryName: Nullable(Type.String()),
  subCategoryId: Type.Integer({ description: "Leaf category id when the product sits in a subcategory, else 0" }),
  onSale: Type.Boolean(),
  brandName: Type.String(),
  route: Type.String(),
  isInStock: Type.Boolean(),
  disableBuyButton: Type.Boolean(),
  requestedQuantity: Type.Number({ description: "Quantity of this product in the caller's cart (0 if none / anonymous)" }),
  isInCart: Type.Boolean(),
  quantity: Type.Integer(ext("Units in stock")),
  currency: Type.Literal("GEL", ext("Currency of all prices")),
};

export const ProductDashboardModel = Type.Object(productCoreFields, { $id: "ProductDashboardModel" });

export const ProductModel = Type.Object(
  {
    ...productCoreFields,
    description: Type.String(),
    images: Type.Array(Type.String()),
    specificationGroup: Type.Array(ProductSpecificationGroupModel),
    mainSpecification: Type.Array(MainProductSpecificationModel),
    salePrice: Nullable(Type.Number(ext("Alias: price when on sale, else null"))),
    translations: ProductTranslations,
  },
  { $id: "ProductModel" },
);

export const CategoryInfoResponseModel = Type.Object({
  categoryId: Type.Integer(),
  name: Type.String(),
  route: Type.String(),
});

export const SearchResponseModel = Type.Object(
  {
    products: Type.Array(Type.Ref("ProductModel")),
    categories: Type.Array(CategoryInfoResponseModel),
    popularSearches: Type.Array(Type.String()),
    productsCount: Type.Integer(),
    categoryName: Nullable(Type.String()),
  },
  { $id: "SearchResponseModel" },
);

export const ProductSearchResponseModel = Type.Object(
  {
    ...baseFields,
    products: Type.Array(Type.Ref("ProductDashboardModel")),
    categories: Type.Array(Type.Object({ id: Type.Integer(), name: Type.String() })),
    hasNextPage: Type.Boolean(),
    totalProductsCount: Type.Integer(),
  },
  { $id: "ProductSearchResponseModel" },
);

export const AvailabilityInStores = Type.Object({
  id: Type.Integer(),
  branchName: Type.String(),
  city: Type.String(),
  address: Type.String(),
  inStock: Type.Boolean(),
});

export const ProductResponseModel = Type.Object(
  {
    ...baseFields,
    product: Type.Ref("ProductModel"),
    availabilityInStores: Type.Array(AvailabilityInStores),
  },
  { $id: "ProductResponseModel" },
);

export const CategoryModel = Type.Object(
  {
    id: Type.Integer(),
    orderNo: Type.Integer(),
    name: Type.String(),
    parentCategoryId: Nullable(Type.Integer()),
    parentCategoryName: Nullable(Type.String()),
    isParentCategory: Type.Boolean(),
    subCategoryIds: Type.Array(Type.Integer()),
    route: Type.String(),
    productsCount: Type.Integer(ext("Products in this category and its children")),
  },
  { $id: "CategoryModel" },
);

export const CategoriesResponseModel = Type.Object(
  { categories: Type.Array(Type.Ref("CategoryModel")) },
  { $id: "CategoriesResponseModel" },
);

const ChildCategory = Type.Object({
  id: Type.Integer(),
  name: Type.String(),
  orderNo: Type.Integer(),
  url: Type.String(),
});

export const GetAllParentCategoryResponseModel = Type.Object(
  { ...ChildCategory.properties, childCategories: Type.Array(ChildCategory) },
  { $id: "GetAllParentCategoryResponseModel" },
);

// ---------- Auth & user ----------

export const SendOtpRequestModel = Type.Object(
  {
    address: Type.String({ description: "Phone number, e.g. +995555123456 or 555123456", examples: ["+995555123456"] }),
    userId: Type.Optional(Nullable(Type.Integer())),
  },
  { title: "SendOtpRequestModel" },
);

export const OtpSendResponseModel = Type.Object(
  {
    ...baseFields,
    codeAlreadySent: Type.Boolean(),
    retryAfterSeconds: Type.Integer(),
    sent: Type.Boolean(ext("Always true in the mock")),
    demoOtp: Type.String(ext("[MOCK] website login only: the random code that was also sent by SMS. Never returned for purpose \"oauth\".")),
  },
  { $id: "OtpSendResponseModel" },
);

export const LoginRequestModel = Type.Object(
  {
    username: Type.String({ description: "Phone number", examples: ["+995555123456"] }),
    code: Type.String({ description: "OTP code", examples: ["123456"] }),
  },
  { title: "LoginRequestModel" },
);

export const LoginResponseModel = Type.Object(
  {
    ...baseFields,
    accessToken: Type.String(),
    refreshToken: Type.String(),
    userId: Type.Integer(ext("Authenticated user id")),
    expiresIn: Type.Integer(ext("Access token lifetime, seconds")),
  },
  { $id: "LoginResponseModel" },
);

export const RefreshRequest = Type.Object(
  { refreshToken: Type.Optional(Type.String()) },
  { description: "[EXT] Real Zoommer documents no body; the mock also accepts the refresh token in the body or as Bearer." },
);

export const UserProfileResponse = Type.Object(
  {
    ...baseFields,
    id: Type.Integer(),
    name: Type.String(),
    lastName: Type.String(),
    phone: Type.String(),
    email: Nullable(Type.String()),
    language: Type.Integer({ description: "Mock mapping: 1 = Georgian, 2 = English (the Zoommer Swagger does not document the values)" }),
    city: Nullable(Type.String()),
    country: Nullable(Type.String()),
    zip: Nullable(Type.String()),
    addresses: Type.Array(Type.Ref("AddressModel"), ext("Saved delivery addresses (same as GET /v1/Address)")),
  },
  { $id: "UserProfileResponse" },
);

export const AddressModel = Type.Object(
  {
    id: Type.Integer(),
    address: Type.String(),
    comment: Nullable(Type.String()),
    type: Nullable(Type.String()),
    latitude: Type.Number(),
    longitude: Type.Number(),
    isMain: Type.Boolean(),
    deliveryMinutes: Type.Integer(),
    deliveryFee: Type.Number(),
  },
  { $id: "AddressModel" },
);

export const AddressesResponseModel = Type.Object(
  { addresses: Type.Array(Type.Ref("AddressModel")) },
  { $id: "AddressesResponseModel" },
);

export const AddressCreateModel = Type.Object(
  {
    address: Type.String({ minLength: 3 }),
    latitude: Type.Optional(Type.Number()),
    longitude: Type.Optional(Type.Number()),
    comment: Type.Optional(Nullable(Type.String())),
    addressType: Type.Optional(Nullable(Type.String())),
    isMain: Type.Optional(Type.Boolean()),
    city: Type.Optional(Nullable(Type.String())),
    state: Type.Optional(Nullable(Type.String())),
    country: Type.Optional(Nullable(Type.String())),
    zip: Type.Optional(Nullable(Type.String())),
  },
  { title: "AddressCreateModel" },
);

export const AddressEditModel = Type.Object(
  {
    id: Type.Integer(),
    address: Type.Optional(Type.String({ minLength: 3 })),
    latitude: Type.Optional(Type.Number()),
    longitude: Type.Optional(Type.Number()),
    comment: Type.Optional(Nullable(Type.String())),
    addressType: Type.Optional(Nullable(Type.String())),
    isMain: Type.Optional(Type.Boolean()),
  },
  { title: "AddressEditModel" },
);

export const AddressMutationResponse = Type.Object({
  ...baseFields,
  addressId: Type.Integer(ext("Id of the created/changed address")),
});

// ---------- Cart ----------

export const AddCartItemRequestModel = Type.Object(
  {
    productId: Type.Union([Type.Integer(), Type.String()], {
      description: "Product id. [EXT] The mock also resolves a barCode or route slug string.",
    }),
    quantity: Type.Integer({
      minimum: 0,
      description: "Target quantity for this product in the cart. 0 removes the line.",
    }),
    cartId: Type.Optional(Nullable(Type.Integer())),
  },
  { title: "AddCartItemRequestModel" },
);

export const AddCartItemResponseModel = Type.Object(
  {
    ...baseFields,
    cartId: Type.Integer(),
    isInCart: Type.Boolean(),
    cart: Type.Ref("CartResponseModel", ext("Cart after the change")),
  },
  { $id: "AddCartItemResponseModel" },
);

export const CartResponseItemModel = Type.Object({
  productId: Type.Integer(),
  productName: Type.String(),
  barCode: Type.String(ext("Product barcode / SKU")),
  quantity: Type.Integer(),
  price: Type.Number({ description: "Unit price, GEL" }),
  previousPrice: Nullable(Type.Number()),
  lineTotal: Type.Number(ext("price × quantity, GEL")),
  imageUrl: Type.String(),
  inStock: Type.Boolean(ext("Enough stock for the requested quantity right now")),
  availableQuantity: Type.Integer(ext("Units in stock right now")),
});

export const CartResponseModel = Type.Object(
  {
    ...baseFields,
    cartId: Type.Integer(),
    items: Type.Array(CartResponseItemModel),
    totalCount: Type.Integer(),
    totalPrice: Type.Number({ description: "Sum of item lines, GEL (no delivery)" }),
    totalPreviousPrice: Type.Number(),
    amountDueNow: Type.Number(),
    subtotal: Type.Number(ext("Same as totalPrice")),
    deliveryFee: Type.Number(ext("Courier fee to the main address, GEL (0 for an empty cart)")),
    total: Type.Number(ext("subtotal + deliveryFee, GEL")),
    currency: Type.Literal("GEL"),
  },
  { $id: "CartResponseModel" },
);

// ---------- Orders ----------

export const OrderStatusSchema = Type.Union(
  ORDER_STATUSES.map((s) => Type.Literal(s)),
  { $id: "OrderStatus" },
);

const OptStr = () => Type.Optional(Nullable(Type.String()));
const OptInt = () => Type.Optional(Nullable(Type.Integer()));
export const OrderRequestModel = Type.Object(
  {
    preOrderTermsAccepted: Type.Optional(Nullable(Type.Boolean())),
    orderId: OptInt(),
    customerIp: OptStr(),
    addressId: Type.Optional(Nullable(Type.Integer({ description: "Saved address id (courier); defaults to the main address" }))),
    cardId: OptInt(),
    saveCard: Type.Optional(Nullable(Type.Boolean())),
    applePay: Type.Optional(Nullable(Type.Boolean())),
    paymentType: Type.Optional(Nullable(Type.String({ description: "Mock accepts `card` (Flitt). Default card.", examples: ["card"] }))),
    deliveryType: Type.Optional(Nullable(Type.String({ description: "`courier` (ადგილზე მომიტანეთ) or `pickup` (ჩემით წავიღებ)", examples: ["courier"] }))),
    comment: OptStr(),
    merchantId: OptInt(),
    branchId: Type.Optional(Nullable(Type.Integer({ description: "Pickup branch id (GET /v1/Shops/branches)" }))),
    invoiceEmail: OptStr(),
    packedProductIds: OptStr(),
    loanType: OptStr(),
    loanMonth: OptInt(),
    recipientType: Type.Optional(Nullable(Type.Integer({ description: "0 physical person, 1 legal entity" }))),
    recipientFirstName: OptStr(),
    recipientLastName: OptStr(),
    recipientPersonalNumber: OptStr(),
    recipientPhoneNumber: OptStr(),
    recipientCompanyType: OptInt(),
    recipientCompanyName: OptStr(),
    recipientCompanyIdentifier: OptStr(),
    recipientCompanyPhoneNumber: OptStr(),
    recipientCompanyAddress: OptStr(),
    clarityIdentifier: OptStr(),
    paymentProvider: OptInt(),
    advertisingInfo: Type.Optional(Nullable(Type.Any())),
  },
  { title: "OrderRequestModel" },
);

export const OrderCreateResponseModel = Type.Object(
  {
    ...baseFields,
    orderId: Type.Integer(),
    amount: Type.Number({ description: "Amount to pay, GEL" }),
    needsRedirection: Type.Boolean(),
    payRedirectUrl: Nullable(Type.String()),
    paymentId: Type.Integer({ description: "Payment id once /v1/Payments/start ran" }),
    order: Type.Ref("OrderResponseModel", ext("Full created order")),
  },
  { $id: "OrderCreateResponseModel" },
);

export const OrderDetailModel = Type.Object({
  id: Type.Integer(),
  productId: Type.Integer(),
  product: Type.String({ description: "Product name" }),
  productImageUrl: Type.String(),
  barCode: Type.String(),
  quantity: Type.Integer(),
  price: Type.Number({ description: "Unit price at checkout, GEL" }),
  fullPrice: Type.Number({ description: "price × quantity, GEL" }),
  status: Type.String(),
});

export const OrderFeeModel = Type.Object({ name: Type.String(), amount: Type.Number(), description: Nullable(Type.String()) });

export const OrderPaymentInfo = Type.Object(
  {
    method: Type.String(),
    provider: Type.String(),
    flittOrderId: Nullable(Type.String()),
    flittStatus: Nullable(Type.String()),
    paidAmountGel: Nullable(Type.Number()),
    paidAt: Nullable(Type.String()),
    refundReason: Nullable(Type.String()),
    refundedAmountGel: Nullable(Type.Number()),
    refundedAt: Nullable(Type.String()),
  },
  ext("Flitt payment and refund metadata"),
);

export const OrderResponseModel = Type.Object(
  {
    ...baseFields,
    id: Type.Integer(),
    userId: Type.Integer(),
    orderNo: Type.String(),
    orderStatus: Type.Ref("OrderStatus"),
    price: Type.Number({ description: "Items subtotal, GEL" }),
    deliveryPrice: Type.Number(),
    discount: Type.Number(),
    totalPrice: Type.Number({ description: "Grand total, GEL" }),
    payedPrice: Type.Number(),
    hasReturnedAmount: Type.Boolean(),
    returnedAmount: Type.Number(),
    paymentType: Type.String(),
    payedBy: Nullable(Type.String()),
    address: Type.String(),
    addressComment: Nullable(Type.String()),
    toLatitude: Type.Number(),
    toLongitude: Type.Number(),
    comment: Nullable(Type.String()),
    orderDetails: Type.Array(OrderDetailModel),
    fees: Type.Array(OrderFeeModel),
    orderFees: Type.Array(OrderFeeModel, { description: "Same as fees (OrderModel name, used in GET /v1/Orders)" }),
    approximateDeliveryMin: Type.Integer(),
    createDate: Type.String(),
    canCancelOrder: Type.Boolean(),
    canReturnOrder: Type.Boolean(),
    currency: Type.Literal("GEL"),
    deliveryType: Type.String(ext("courier")),
    addressId: Type.Integer(ext("Saved address id used for delivery")),
    payment: OrderPaymentInfo,
    statusHistory: Type.Array(
      Type.Object({ status: Type.String(), at: Type.String(), by: Type.String(), note: Type.Optional(Type.String()) }),
      ext("Audit trail of status changes"),
    ),
  },
  { $id: "OrderResponseModel" },
);

export const OrdersListResponseModel = Type.Object(
  {
    orders: Type.Array(Type.Ref("OrderResponseModel")),
    ordersCount: Type.Integer(),
  },
  { $id: "OrdersListResponseModel" },
);

export const OrderIdQuery = Type.Object({ orderId: Type.Integer() });

/** Every schema with an $id, registered once via app.addSchema so Type.Ref works and /docs lists them. */
export const sharedSchemas = [
  BaseResponseModel,
  ErrorResponse,
  ProductDashboardModel,
  ProductModel,
  SearchResponseModel,
  ProductSearchResponseModel,
  ProductResponseModel,
  CategoryModel,
  CategoriesResponseModel,
  GetAllParentCategoryResponseModel,
  OtpSendResponseModel,
  LoginResponseModel,
  AddressModel,
  AddressesResponseModel,
  UserProfileResponse,
  CartResponseModel,
  AddCartItemResponseModel,
  OrderStatusSchema,
  OrderResponseModel,
  OrderCreateResponseModel,
  OrdersListResponseModel,
];
