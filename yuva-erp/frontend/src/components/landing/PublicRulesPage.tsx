import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { RulesText } from '../views/RulesView';

// The rules and regulations of one coaching, open to anybody (a teacher who wants to join reads them before calling the principal).
export const PublicRulesPage: React.FC<{ orgId: string }> = ({ orgId }) => (
  <div className="ui-layer min-h-screen bg-ui-bg py-8 px-4">
    <main className="ui-card max-w-3xl mx-auto p-5 sm:p-8">
      <RulesText publicOrgId={orgId} />
      <div className="mt-8 pt-6 border-t border-slate-200 flex justify-center">
        <a
          href="/"
          className="ui-btn ui-btn-primary"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to AcademiaOS
        </a>
      </div>
    </main>
  </div>
);
