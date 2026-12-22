/**
 * Express route handlers for Journey Guardian lifecycle and safety check-ins (/api/journey/*).
 */
export function createJourneyController({ journeyService }) {
  return {
    async getCurrent(req, res, next) {
      try {
        const result = await journeyService.getJourneyState({
          userId: req.auth.user.id,
        })
        res.status(200).json(result)
      } catch (error) {
        next(error)
      }
    },

    async start(req, res, next) {
      try {
        const journey = await journeyService.startJourney({
          userId: req.auth.user.id,
          routeSummary: req.body?.routeSummary,
          checkInIntervalMinutes: req.body?.checkInIntervalMinutes,
        })
        res.status(201).json({ journey })
      } catch (error) {
        next(error)
      }
    },

    async updateProgress(req, res, next) {
      try {
        const journey = await journeyService.updateProgress({
          userId: req.auth.user.id,
          journeyId: req.params?.journeyId,
          progress: req.body?.progress || req.body,
        })
        res.status(200).json({ journey })
      } catch (error) {
        next(error)
      }
    },

    async recordCheckIn(req, res, next) {
      try {
        const journey = await journeyService.recordCheckIn({
          userId: req.auth.user.id,
          journeyId: req.params?.journeyId,
          action: req.body?.action,
          snoozeMinutes: req.body?.snoozeMinutes,
          note: req.body?.note,
        })
        res.status(200).json({ journey })
      } catch (error) {
        next(error)
      }
    },

    async checkInContact(req, res, next) {
      try {
        const result = await journeyService.handleTrustedContactCheckIn({
          userId: req.auth.user.id,
          journeyId: req.params?.journeyId,
          requester: req.auth.user,
          contactId: req.body?.contactId,
          mode: req.body?.mode,
          includeLocation: Boolean(req.body?.includeLocation),
          locationSnapshot: req.body?.locationSnapshot,
          customMessage: req.body?.customMessage,
        })
        res.status(200).json(result)
      } catch (error) {
        next(error)
      }
    },

    async complete(req, res, next) {
      try {
        const journey = await journeyService.endJourney({
          userId: req.auth.user.id,
          journeyId: req.params?.journeyId,
          outcome: 'COMPLETED',
        })
        res.status(200).json({ journey })
      } catch (error) {
        next(error)
      }
    },

    async cancel(req, res, next) {
      try {
        const journey = await journeyService.endJourney({
          userId: req.auth.user.id,
          journeyId: req.params?.journeyId,
          outcome: 'CANCELLED',
        })
        res.status(200).json({ journey })
      } catch (error) {
        next(error)
      }
    },
  }
}
