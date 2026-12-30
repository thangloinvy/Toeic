/**
 * Strangler Facade cho toàn bộ dịch vụ dữ liệu (`dataService`).
 * Toàn bộ logic nghiệp vụ đã được tách gọn theo miền vào `src/services/domains/*`,
 * giữ 100% tương thích ngược về tên hàm, chữ ký TypeScript và named exports.
 */
export {
  clearAssignmentBrowserDraft,
  clearStudentSession,
  getExamDraftStorageKey,
  loadStudentSession,
  resolveEffectiveStudentPin,
  saveStudentSession,
} from './domains/sharedRpcHelpers';

import { analyticsDomain } from './domains/analyticsDomain';
import { auditionSongsDomain } from './domains/auditionSongsDomain';
import { errorBankDomain } from './domains/errorBankDomain';
import { examDomain } from './domains/examDomain';
import { questionMaintenanceDomain } from './domains/questionMaintenanceDomain';
import { readingDomain } from './domains/readingDomain';
import { studentAuthDomain } from './domains/studentAuthDomain';
import { teacherAuthDomain } from './domains/teacherAuthDomain';
import { vocabLibraryDomain } from './domains/vocabLibraryDomain';
import { vocabSrsDomain } from './domains/vocabSrsDomain';
import { contentLibraryDomain } from './modules/contentLibraryService';

export const dataService = {
  ...studentAuthDomain,
  ...teacherAuthDomain,
  ...examDomain,
  ...questionMaintenanceDomain,
  ...errorBankDomain,
  ...vocabSrsDomain,
  ...vocabLibraryDomain,
  ...auditionSongsDomain,
  ...readingDomain,
  ...analyticsDomain,
  ...contentLibraryDomain,
};
