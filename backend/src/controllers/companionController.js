/**
 * Express route handlers for the AI Travel Companion (/api/companion/*).
 */
export function createCompanionController({ companionService }) {
  return {
    async getStatus(_req, res, next) {
      try {
        const status = await companionService.getStatus()
        res.status(200).json(status)
      } catch (error) {
        next(error)
      }
    },

    async chat(req, res, next) {
      try {
        const result = await companionService.generateReply({
          viewerUserId: req.auth.user.id,
          message: req.body?.message,
          history: req.body?.history,
          travelContext: req.body?.travelContext,
          shareTravelContext: Boolean(req.body?.shareTravelContext),
        })
        res.status(200).json(result)
      } catch (error) {
        next(error)
      }
    },
  }
}
