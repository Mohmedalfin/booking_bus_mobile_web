import type { RequestHandler } from "express";
import { adminActor, sendData } from "../../common/http.js";
import {
  busIdSchema,
  createBusSchema,
  listBusesQuerySchema,
  toAdminBusDto,
  toPublicBusDto,
  updateBusSchema,
} from "./fleet.schemas.js";
import type { createFleetService } from "./fleet.service.js";

type FleetService = ReturnType<typeof createFleetService>;

export function createFleetController(service: FleetService) {
  const listPublic: RequestHandler = async (_req, res) => {
    const items = await service.listPublic();
    sendData(res, {
      items: items.map(({ id, bus }) => toPublicBusDto(id, bus)),
    });
  };

  const getPublic: RequestHandler = async (req, res) => {
    const id = busIdSchema.parse(req.params.busId);
    sendData(res, toPublicBusDto(id, await service.getPublic(id)));
  };

  const listAdmin: RequestHandler = async (req, res) => {
    const filter = listBusesQuerySchema.parse(req.query);
    const items = await service.listAdmin(filter);
    sendData(res, {
      items: items.map(({ id, bus }) => toAdminBusDto(id, bus)),
    });
  };

  const getAdmin: RequestHandler = async (req, res) => {
    const id = busIdSchema.parse(req.params.busId);
    sendData(res, toAdminBusDto(id, await service.getBus(id)));
  };

  const create: RequestHandler = async (req, res) => {
    const input = createBusSchema.parse(req.body);
    const { id, bus } = await service.create(input, adminActor(res));
    sendData(res, toAdminBusDto(id, bus), 201);
  };

  const update: RequestHandler = async (req, res) => {
    const id = busIdSchema.parse(req.params.busId);
    const input = updateBusSchema.parse(req.body);
    sendData(
      res,
      toAdminBusDto(id, await service.update(id, input, adminActor(res))),
    );
  };

  return { listPublic, getPublic, listAdmin, getAdmin, create, update };
}
