/**
 * Express route handlers for trusted emergency contacts and SOS assistance workflow (/api/sos/*).
 */
export function createSosController({ sosService }) {
  return {
    async getState(req, res, next) {
      try {
        const result = await sosService.getSosState({
          userId: req.auth.user.id,
        })
        res.status(200).json(result)
      } catch (error) {
        next(error)
      }
    },

    async addContact(req, res, next) {
      try {
        const contact = await sosService.addTrustedContact({
          userId: req.auth.user.id,
          name: req.body?.name,
          relationship: req.body?.relationship,
          phone: req.body?.phone,
          email: req.body?.email,
        })
        res.status(201).json({ contact })
      } catch (error) {
        next(error)
      }
    },

    async updateContact(req, res, next) {
      try {
        const contact = await sosService.updateTrustedContact({
          userId: req.auth.user.id,
          contactId: req.params?.contactId,
          name: req.body?.name,
          relationship: req.body?.relationship,
          phone: req.body?.phone,
          email: req.body?.email,
        })
        res.status(200).json({ contact })
      } catch (error) {
        next(error)
      }
    },

    async deleteContact(req, res, next) {
      try {
        const result = await sosService.deleteTrustedContact({
          userId: req.auth.user.id,
          contactId: req.params?.contactId,
        })
        res.status(200).json(result)
      } catch (error) {
        next(error)
      }
    },

    async prepareEvent(req, res, next) {
      try {
        const result = await sosService.prepareSosEvent({
          userId: req.auth.user.id,
          requester: req.auth.user,
          customMessage: req.body?.customMessage,
          locationShared: Boolean(req.body?.locationShared),
          locationSnapshot: req.body?.locationSnapshot,
          selectedContactIds: req.body?.selectedContactIds,
          idempotencyKey: req.body?.idempotencyKey,
        })
        res.status(result.reusedDraft ? 200 : 201).json(result)
      } catch (error) {
        next(error)
      }
    },

    async confirmEvent(req, res, next) {
      try {
        const result = await sosService.confirmSosEvent({
          userId: req.auth.user.id,
          requester: req.auth.user,
          eventId: req.params?.eventId,
        })
        res.status(200).json(result)
      } catch (error) {
        next(error)
      }
    },

    async cancelEvent(req, res, next) {
      try {
        const event = await sosService.cancelSosEvent({
          userId: req.auth.user.id,
          eventId: req.params?.eventId,
        })
        res.status(200).json({ event })
      } catch (error) {
        next(error)
      }
    },

    async acknowledgeEvent(req, res, next) {
      try {
        const event = await sosService.acknowledgeSosEvent({
          userId: req.auth.user.id,
          eventId: req.params?.eventId,
          note: req.body?.note,
        })
        res.status(200).json({ event })
      } catch (error) {
        next(error)
      }
    },
  }
}
