// [ZOOMMER] User profile and saved delivery addresses.

import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox";
import { Type } from "typebox";
import { db, nextId } from "../data/store.ts";
import { notFound } from "../lib/errors.ts";
import { userAddresses } from "../lib/lookup.ts";
import { addressView, ok } from "../lib/views.ts";
import { authedUser, requireAuth } from "../middleware/auth.ts";
import { AddressCreateModel, AddressEditModel, AddressMutationResponse, errorResponses } from "../schemas/zoommer.ts";
import type { Address } from "../types.ts";

const secured = { security: [{ bearerAuth: [] }] };

function makeMain(userId: number, main: Address): void {
  for (const a of userAddresses(userId)) a.isMain = a.id === main.id;
}

export const userRoutes: FastifyPluginAsyncTypebox = async (app) => {
  app.addHook("preHandler", requireAuth);

  app.get(
    "/v1/Users/profile",
    {
      schema: {
        ...secured,
        tags: ["Users"],
        summary: "Current user profile (+ [EXT] saved addresses)",
        response: { 200: Type.Ref("UserProfileResponse"), ...errorResponses(401) },
      },
    },
    async (req) => {
      const u = authedUser(req);
      const addresses = userAddresses(u.id);
      const main = addresses.find((a) => a.isMain) ?? addresses[0];
      return {
        ...ok(),
        id: u.id,
        name: u.name,
        lastName: u.lastName,
        phone: u.phone,
        email: u.email || null,
        language: u.language === "en" ? 2 : 1,
        city: main?.city ?? null,
        country: main?.country ?? null,
        zip: main?.zip ?? null,
        addresses: addresses.map(addressView),
      };
    },
  );

  app.get(
    "/v1/Address",
    {
      schema: {
        ...secured,
        tags: ["Address"],
        summary: "Saved delivery addresses",
        response: { 200: Type.Ref("AddressesResponseModel"), ...errorResponses(401) },
      },
    },
    async (req) => ({ addresses: userAddresses(authedUser(req).id).map(addressView) }),
  );

  app.post(
    "/v1/Address",
    {
      schema: {
        ...secured,
        tags: ["Address"],
        summary: "Add a delivery address",
        body: AddressCreateModel,
        response: { 200: AddressMutationResponse, ...errorResponses(400, 401) },
      },
    },
    async (req) => {
      const u = authedUser(req);
      const b = req.body;
      const first = userAddresses(u.id).length === 0;
      const a: Address = {
        id: nextId("addressId"),
        userId: u.id,
        address: b.address,
        comment: b.comment ?? "",
        type: b.addressType ?? "home",
        latitude: b.latitude ?? 41.7151,
        longitude: b.longitude ?? 44.8271,
        isMain: first || (b.isMain ?? false),
        city: b.city ?? "თბილისი",
        country: b.country ?? "GE",
        zip: b.zip ?? "",
      };
      db.addresses.push(a);
      if (a.isMain) makeMain(u.id, a);
      return { ...ok("Address added"), addressId: a.id };
    },
  );

  app.put(
    "/v1/Address",
    {
      schema: {
        ...secured,
        tags: ["Address"],
        summary: "Edit a delivery address",
        body: AddressEditModel,
        response: { 200: AddressMutationResponse, ...errorResponses(400, 401, 404) },
      },
    },
    async (req) => {
      const u = authedUser(req);
      const b = req.body;
      const a = userAddresses(u.id).find((x) => x.id === b.id);
      if (!a) throw notFound("Address", { addressId: b.id });
      if (b.address != null) a.address = b.address;
      if (b.latitude != null) a.latitude = b.latitude;
      if (b.longitude != null) a.longitude = b.longitude;
      if (b.comment !== undefined) a.comment = b.comment ?? "";
      if (b.addressType != null) a.type = b.addressType;
      if (b.isMain) makeMain(u.id, a);
      return { ...ok("Address updated"), addressId: a.id };
    },
  );

  app.delete(
    "/v1/Address",
    {
      schema: {
        ...secured,
        tags: ["Address"],
        summary: "Delete a delivery address",
        querystring: Type.Object({ id: Type.Integer() }),
        response: { 200: AddressMutationResponse, ...errorResponses(401, 404) },
      },
    },
    async (req) => {
      const u = authedUser(req);
      const a = userAddresses(u.id).find((x) => x.id === req.query.id);
      if (!a) throw notFound("Address", { addressId: req.query.id });
      db.addresses = db.addresses.filter((x) => x.id !== a.id);
      const next = userAddresses(u.id)[0];
      if (a.isMain && next) makeMain(u.id, next);
      return { ...ok("Address deleted"), addressId: a.id };
    },
  );
};
