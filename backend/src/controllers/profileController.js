/**
 * Express route handlers for user profile, safety/companion preferences,
 * password rotation, and privacy deletion requests (/api/profile/*).
 */
export function createProfileController({ profileService }) {
  return {
    async getProfile(req, res, next) {
      try {
        const result = await profileService.getProfileAndPreferences({
          user: req.auth.user,
        })
        res.status(200).json(result)
      } catch (error) {
        next(error)
      }
    },

    async updateProfile(req, res, next) {
      try {
        const result = await profileService.updateProfile({
          user: req.auth.user,
          name: req.body?.name,
          email: req.body?.email,
        })
        res.status(200).json(result)
      } catch (error) {
        next(error)
      }
    },

    async updatePreferences(req, res, next) {
      try {
        const result = await profileService.updatePreferences({
          userId: req.auth.user.id,
          rawPreferences: req.body?.preferences || req.body,
        })
        res.status(200).json(result)
      } catch (error) {
        next(error)
      }
    },

    async changePassword(req, res, next) {
      try {
        const result = await profileService.changePassword({
          user: req.auth.user,
          currentPassword: req.body?.currentPassword,
          password: req.body?.password,
          confirmPassword: req.body?.confirmPassword,
          userAgent: req.headers['user-agent'] || '',
          req,
          res,
        })
        res.status(200).json(result)
      } catch (error) {
        next(error)
      }
    },

    async deletionRequest(req, res, next) {
      try {
        const result = await profileService.handleDeletionRequest({
          userId: req.auth.user.id,
          action: req.body?.action,
          reason: req.body?.reason,
        })
        res.status(200).json(result)
      } catch (error) {
        next(error)
      }
    },
  }
}
