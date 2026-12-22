import { useI18n } from '../../../i18n';
import { useCallback, useState } from 'react';
import type { DatasetDetail } from '@shared/api';
import { ConnectionDialog, ConnectionField } from './ConnectionDialog';
import type { ConnectionDialogProps } from './ConnectionDialog';

export function MySQLDialog(props: ConnectionDialogProps) {
  return <MySQLProtocolDialog {...props} type="mysql" />;
}

export function SeekDBDialog(props: ConnectionDialogProps) {
  return <MySQLProtocolDialog {...props} type="seekdb" />;
}

export function StarRocksDialog(props: ConnectionDialogProps) {
  return <MySQLProtocolDialog {...props} type="starrocks" />;
}

function MySQLProtocolDialog({
  datasetId,
  onClose,
  type,
}: ConnectionDialogProps & { type: 'mysql' | 'seekdb' | 'starrocks' }) {
  const i18n = useI18n();
  const defaultPort = type === 'seekdb' ? 2881 : type === 'starrocks' ? 9030 : 3306;
  const [form, setForm] = useState({
    name: '',
    host: type === 'seekdb' ? '127.0.0.1' : 'localhost',
    port: String(defaultPort),
    database: '',
    user: '',
    password: '',
  });

  const loadConnection = useCallback(
    ({ name, sourceConfig }: DatasetDetail) => {
      if (sourceConfig.type !== type) throw new Error(i18n(`errors.${type}.sourceTypeMismatch`));
      const { host, port = defaultPort, database, user = '' } = sourceConfig.options;
      setForm({ name, host, port: String(port), database, user, password: '' });
    },
    [defaultPort, i18n, type],
  );

  const { name, ...options } = form;

  return (
    <ConnectionDialog
      datasetId={datasetId}
      onClose={onClose}
      label={i18n(`datasets.sources.${type}.label`)}
      name={name}
      sourceConfig={{ type, options: { ...options, port: Number(form.port) } }}
      onLoad={loadConnection}
    >
      <ConnectionField
        label={i18n('datasets.fields.name')}
        name="name"
        value={form.name}
        onValueChange={(value) => setForm({ ...form, name: value })}
      />
      <ConnectionField
        label={i18n('connections.fields.host')}
        name="host"
        value={form.host}
        onValueChange={(value) => setForm({ ...form, host: value })}
      />
      <ConnectionField
        label={i18n('connections.fields.port')}
        name="port"
        type="number"
        min={1}
        max={65535}
        step={1}
        value={form.port}
        onValueChange={(value) => setForm({ ...form, port: value })}
      />
      <ConnectionField
        label={i18n('connections.fields.database')}
        name="database"
        value={form.database}
        onValueChange={(value) => setForm({ ...form, database: value })}
      />
      <ConnectionField
        label={i18n('connections.fields.username')}
        name="user"
        value={form.user}
        onValueChange={(value) => setForm({ ...form, user: value })}
      />
      <ConnectionField
        label={i18n('connections.fields.password')}
        name="password"
        type="password"
        required={false}
        placeholder={datasetId ? i18n('connections.fields.passwordReentry') : undefined}
        value={form.password}
        onValueChange={(value) => setForm({ ...form, password: value })}
      />
    </ConnectionDialog>
  );
}
