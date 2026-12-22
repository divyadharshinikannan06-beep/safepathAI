import { CompanionIllustration } from './illustrations/CompanionIllustration'
import { ConnectedIllustration } from './illustrations/ConnectedIllustration'
import { NavigationIllustration } from './illustrations/NavigationIllustration'

export const ONBOARDING_SLIDES = [
  {
    id: 'intelligent-navigation',
    heading: 'Travel with awareness.',
    description:
      'Explore routes using available road conditions, nearby services and time-aware travel information.',
    Illustration: NavigationIllustration,
  },
  {
    id: 'ai-travel-companion',
    heading: 'Assistance on the go.',
    description:
      'Get conversational travel assistance through an intelligent voice and chat companion.',
    Illustration: CompanionIllustration,
  },
  {
    id: 'connected-journeys',
    heading: 'Stay connected.',
    description:
      'Share your journey with trusted contacts and access emergency assistance when needed.',
    Illustration: ConnectedIllustration,
  },
]
