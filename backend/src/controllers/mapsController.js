function createRequestAbortSignal(req, res) {
  const abortController = new AbortController()
  const handleClose = () => {
    if (!res.writableEnded) {
      abortController.abort(new Error('Client closed connection'))
    }
  }
  res.on('close', handleClose)
  return {
    signal: abortController.signal,
    cleanup() {
      res.off('close', handleClose)
    },
  }
}

/**
 * Creates Express route handlers for authenticated OpenStreetMap
 * (Geocoding providers, OSRM, Overpass) and Phase 6 time-aware route analysis requests.
 */
export function createMapsController({
  geocodingService,
  nominatimService = null,
  osrmService,
  overpassService,
  routeAnalysisService,
}) {
  const resolvedGeocoder = geocodingService || nominatimService

  return {
    async getCapabilities(_req, res, next) {
      try {
        res.status(200).json({
          provider: 'openstreetmap',
          supportedTravelModes: osrmService.getSupportedTravelModes(),
          geocodingProviders: resolvedGeocoder?.getConfiguredProviders
            ? resolvedGeocoder.getConfiguredProviders()
            : [],
          attribution: '© OpenStreetMap contributors',
        })
      } catch (error) {
        next(error)
      }
    },

    async searchLocations(req, res, next) {
      const { signal, cleanup } = createRequestAbortSignal(req, res)
      try {
        const result = await resolvedGeocoder.search({
          query: req.body?.query,
          limit: req.body?.limit,
          bias: req.body?.bias,
          signal,
        })
        if (!res.writableEnded) {
          res.status(200).json(result)
        }
      } catch (error) {
        if (!signal.aborted && !res.writableEnded) {
          next(error)
        }
      } finally {
        cleanup()
      }
    },

    async reverseLocation(req, res, next) {
      const { signal, cleanup } = createRequestAbortSignal(req, res)
      try {
        const result = await resolvedGeocoder.reverse({
          latitude: req.body?.latitude,
          longitude: req.body?.longitude,
          signal,
        })
        if (!res.writableEnded) {
          res.status(200).json(result)
        }
      } catch (error) {
        if (!signal.aborted && !res.writableEnded) {
          next(error)
        }
      } finally {
        cleanup()
      }
    },

    async computeRoutes(req, res, next) {
      const { signal, cleanup } = createRequestAbortSignal(req, res)
      try {
        const result = await osrmService.computeRoutes({
          origin: req.body?.origin,
          destination: req.body?.destination,
          travelMode: req.body?.travelMode,
          signal,
        })
        if (!res.writableEnded) {
          res.status(200).json(result)
        }
      } catch (error) {
        if (!signal.aborted && !res.writableEnded) {
          next(error)
        }
      } finally {
        cleanup()
      }
    },

    async analyzeRoutes(req, res, next) {
      const { signal, cleanup } = createRequestAbortSignal(req, res)
      try {
        const result = await routeAnalysisService.analyzeRoutes({
          origin: req.body?.origin,
          destination: req.body?.destination,
          travelMode: req.body?.travelMode,
          departureTime: req.body?.departureTime,
          corridorRadiusMeters: req.body?.corridorRadiusMeters,
          weights: req.body?.weights,
          signal,
        })
        if (!res.writableEnded) {
          res.status(200).json(result)
        }
      } catch (error) {
        if (!signal.aborted && !res.writableEnded) {
          next(error)
        }
      } finally {
        cleanup()
      }
    },

    async searchNearbyPlaces(req, res, next) {
      const { signal, cleanup } = createRequestAbortSignal(req, res)
      try {
        const result = await overpassService.searchNearbyEssentialServices({
          latitude: req.body?.latitude,
          longitude: req.body?.longitude,
          radiusMeters: req.body?.radiusMeters,
          categories: req.body?.categories,
          signal,
        })
        if (!res.writableEnded) {
          res.status(200).json(result)
        }
      } catch (error) {
        if (!signal.aborted && !res.writableEnded) {
          next(error)
        }
      } finally {
        cleanup()
      }
    },
  }
}
