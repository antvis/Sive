import { useI18n } from '../i18n';
import { WorkspacePage } from '../components/WorkspacePage';
import { DataSourcePicker, type ImportActions } from './datasets/DataSourcePicker';

export function WelcomePage(actions: ImportActions) {
  const i18n = useI18n();
  return (
    <WorkspacePage title={i18n('datasets.actions.add')} description={i18n('datasets.picker.description')}>
      <DataSourcePicker {...actions} />
    </WorkspacePage>
  );
}
