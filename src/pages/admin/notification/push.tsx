import React from "react";
import { useTranslation } from "react-i18next";
import { Badge, Button, Callout, Flex, IconButton, Text } from "@radix-ui/themes";
import { Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import PageHeader from "@/components/PageHeader";
import {
  SettingCardLabel,
  SettingCardLongTextInput,
  SettingCardShortTextInput,
  SettingCardSwitch,
  SettingCardsLoading,
} from "@/components/admin/SettingCard";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useRPC2Call } from "@/contexts/RPC2Context";

type PushSettings = {
  enabled: boolean;
  team_id: string;
  key_id: string;
  bundle_id: string;
  has_private_key: boolean;
  device_count: number;
};

type PushDevice = {
  token: string;
  name: string;
  environment: string;
  bundle_id: string;
  last_seen_at: string;
};

type PushResult = { token: string; name: string; status: number; reason?: string; removed?: boolean };

const EMPTY: PushSettings = {
  enabled: false,
  team_id: "",
  key_id: "",
  bundle_id: "",
  has_private_key: false,
  device_count: 0,
};

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** iOS 客户端的 APNs 推送：凭据、已登记设备与测试发送（admin:*Push* RPC） */
const PushNotification = () => {
  const { t } = useTranslation();
  const { call } = useRPC2Call();
  const [settings, setSettings] = React.useState<PushSettings>(EMPTY);
  const [devices, setDevices] = React.useState<PushDevice[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [testing, setTesting] = React.useState(false);

  const reload = React.useCallback(async () => {
    try {
      const [nextSettings, nextDevices] = await Promise.all([
        call<unknown, PushSettings>("admin:getPushSettings"),
        call<unknown, PushDevice[]>("admin:listPushDevices"),
      ]);
      setSettings(nextSettings ?? EMPTY);
      setDevices(nextDevices ?? []);
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setLoading(false);
    }
  }, [call]);

  React.useEffect(() => {
    void reload();
  }, [reload]);

  const save = async (patch: Partial<PushSettings> & { private_key?: string }) => {
    try {
      const next = await call<typeof patch, PushSettings>("admin:setPushSettings", patch);
      setSettings(next ?? EMPTY);
      toast.success(t("notification.push.saved"));
      return true;
    } catch (error) {
      toast.error(errorText(error));
      return false;
    }
  };

  const remove = async (token: string) => {
    try {
      await call("admin:unregisterPushDevice", { token });
      toast.success(t("notification.push.removed"));
      void reload();
    } catch (error) {
      toast.error(errorText(error));
    }
  };

  const test = async (token?: string) => {
    setTesting(true);
    try {
      const results = (await call<unknown, PushResult[]>("admin:testPush", token ? { token } : {})) ?? [];
      const ok = results.filter((r) => r.status === 200).length;
      const failed = results
        .filter((r) => r.status !== 200)
        .map((r) => t("notification.push.test_failed_item", { name: r.name || r.token, reason: r.reason || r.status }));
      const summary = t("notification.push.test_result", { ok, total: results.length });
      if (failed.length === 0) toast.success(summary);
      else toast.warning([summary, ...failed].join("\n"));
      if (results.some((r) => r.removed)) void reload();
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="km-page km-page-admin-notification-push">
      <PageHeader title={t("notification.push.title")} />
      <SettingCardsLoading loading={loading}>
        <div className="flex flex-col gap-km-block">
          <Callout.Root size="1">
            <Callout.Text>{t("notification.push.intro")}</Callout.Text>
          </Callout.Root>
          <SettingCardLabel>{t("notification.push.credentials")}</SettingCardLabel>
          <SettingCardSwitch
            title={t("notification.push.enabled")}
            description={t("notification.push.enabled_desc")}
            defaultChecked={settings.enabled}
            onChange={async (checked) => {
              if (!(await save({ enabled: checked }))) void reload();
            }}
          />
          <SettingCardShortTextInput
            title={t("notification.push.team_id")}
            description={t("notification.push.team_id_desc")}
            defaultValue={settings.team_id}
            OnSave={async (value) => {
              await save({ team_id: value });
            }}
          />
          <SettingCardShortTextInput
            title={t("notification.push.key_id")}
            description={t("notification.push.key_id_desc")}
            defaultValue={settings.key_id}
            OnSave={async (value) => {
              await save({ key_id: value });
            }}
          />
          <SettingCardShortTextInput
            title={t("notification.push.bundle_id")}
            description={t("notification.push.bundle_id_desc")}
            defaultValue={settings.bundle_id}
            placeholder="com.wugan666.komari"
            OnSave={async (value) => {
              await save({ bundle_id: value });
            }}
          />
          <SettingCardLongTextInput
            title={t("notification.push.private_key")}
            description={
              settings.has_private_key
                ? t("notification.push.private_key_saved")
                : t("notification.push.private_key_desc")
            }
            defaultValue=""
            OnSave={async (value, textArea) => {
              if (!value.trim()) return;
              if (await save({ private_key: value })) textArea.value = "";
            }}
          />

          <Flex justify="between" align="center">
            <SettingCardLabel>{t("notification.push.devices")}</SettingCardLabel>
            <Button
              variant="soft"
              disabled={testing || devices.length === 0 || !settings.enabled}
              onClick={() => void test()}
            >
              <Send size={14} />
              {t("notification.push.test")}
            </Button>
          </Flex>
          {devices.length === 0 ? (
            <Text size="2" color="gray">
              {t("notification.push.no_devices")}
            </Text>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("notification.push.device_name")}</TableHead>
                  <TableHead>{t("notification.push.environment")}</TableHead>
                  <TableHead>{t("notification.push.last_seen")}</TableHead>
                  <TableHead>{t("common.action")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {devices.map((device) => (
                  <TableRow key={device.token}>
                    <TableCell>
                      <Flex direction="column">
                        <span>{device.name || "iOS"}</span>
                        <Text size="1" color="gray">
                          {device.token.slice(0, 8)}…{device.token.slice(-8)}
                        </Text>
                      </Flex>
                    </TableCell>
                    <TableCell>
                      <Badge color={device.environment === "development" ? "amber" : "green"}>
                        {device.environment === "development"
                          ? t("notification.push.env_development")
                          : t("notification.push.env_production")}
                      </Badge>
                    </TableCell>
                    <TableCell>{new Date(device.last_seen_at).toLocaleString()}</TableCell>
                    <TableCell>
                      <Flex gap="2">
                        <IconButton
                          variant="soft"
                          disabled={testing || !settings.enabled}
                          title={t("notification.push.test")}
                          onClick={() => void test(device.token)}
                        >
                          <Send size={14} />
                        </IconButton>
                        <IconButton
                          variant="soft"
                          color="red"
                          title={t("notification.push.remove")}
                          onClick={() => void remove(device.token)}
                        >
                          <Trash2 size={14} />
                        </IconButton>
                      </Flex>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
      </SettingCardsLoading>
    </div>
  );
};

export default PushNotification;
