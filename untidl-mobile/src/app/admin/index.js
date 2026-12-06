// The Admin Panel, native (the website's public/js/admin.js): every page this staff member may use, each its own
// native screen (app/admin/[section].js, user/[id], server/[id], ticket/[id], award/[id]). Until they pass the admin
// test, only the test.
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { req, useS } from '../../lib/data';
import { sections } from '../../lib/admin';
import { t } from '../../lib/i18n';
import { C } from '../../lib/config';
import { Card, Hint, NavRow, Page } from '../../components/AdminKit';

export default function Admin() {
  const s = useS();
  const [stats, setStats] = useState(null);
  const load = useCallback(async () => { const r = await req('admin:stats'); if (!r.error) setStats(r); }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  const list = sections(stats);
  const open = (key) => (key === 'admintest' ? router.push('/admintest') : router.push(`/admin/${key}`));
  return (
    <Page title={t('Admin Panel')} onRefresh={load}>
      {s.me?.adminTestPending ? <Hint>{t('Your admin tools and your ReTidl TR roles are paused until you pass it with at least 85%.')}</Hint> : null}
      <Card style={{ padding: 0, gap: 0 }}>
        {list.map(([key, title, icon, color, badge], i) => (
          <View key={key} style={i ? { borderTopWidth: 0.5, borderTopColor: C.line } : null}>
            <NavRow icon={icon} color={color} label={t(title)} badge={badge} onPress={() => open(key)} />
          </View>
        ))}
      </Card>
      <Hint>{t('Everything you do here is recorded in the Audit Log.')}</Hint>
    </Page>
  );
}
