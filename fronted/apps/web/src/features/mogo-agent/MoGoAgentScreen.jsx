import React from 'react';
import { FeaturePlanningScreen } from '../../components/FeaturePlanningScreen';

export function MoGoAgentScreen({ onBack, onOpenProfile, onOpenSettings }) {
  return (
    <FeaturePlanningScreen
      titleKey="mogoAgentTitle"
      descriptionKey="mogoAgentPlanning"
      backKey="mogoAgentBack"
      onBack={onBack}
      onOpenProfile={onOpenProfile}
      onOpenSettings={onOpenSettings}
    />
  );
}
