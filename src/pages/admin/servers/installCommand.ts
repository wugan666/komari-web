import { OWNED_AGENT_REPOSITORY } from "@/utils/ownedSources";
import { quotePowerShellArg, quoteShellArg, quoteShellArgs } from "@/utils/shellQuote";
import { toast } from "sonner";
import type { InstallOptionsState } from "./useInstallOptions";

export interface InstallCommandTarget {
  /** 设置里的脚本域名，为空时使用当前站点地址 */
  scriptDomain?: string;
  /** 身份参数：一键部署为 ["-t", token]，自动发现为 ["--auto-discovery", key] */
  identityArgs: string[];
  /** Docker 指令是否挂载自动发现的身份文件（仅自动发现） */
  persistAutoDiscovery?: boolean;
}

/** 生成 Agent 安装指令（自动发现与一键部署共用） */
export function buildInstallCommand(
  state: InstallOptionsState,
  { scriptDomain, identityArgs, persistAutoDiscovery = false }: InstallCommandTarget
): string {
  const {
    selectedPlatform,
    installOptions,
    enableGhproxy,
    enableCustomDir,
    enableCustomServiceName,
    enableIncludeNics,
    enableExcludeNics,
    enableIncludeMountpoints,
    enableInterval,
    enableMonthRotate,
    enableInstallVersion,
  } = state;
  const host = (function () {
    if (!scriptDomain) {
      return window.location.origin;
    }
    if (scriptDomain.startsWith("http")) {
      return scriptDomain.replace(/\/+$/, "");
    }
    // 安装命令以 root 执行，未写协议时一律走 HTTPS，避免被中间人替换脚本
    return `https://${scriptDomain.replace(/\/+$/, "")}`;
  })();
  // 控制器自身提供的 Agent 安装包入口（install.sh + 二进制 + 校验），不走 GitHub。
  const controllerBase = `${host}/download/agent`;
  const args: string[] = ["-e", host, ...identityArgs];
  if (installOptions.disableWebSsh) {
    args.push("--disable-web-ssh");
  }
  if (installOptions.disableAutoUpdate) {
    args.push("--disable-auto-update");
  }
  if (installOptions.ignoreUnsafeCert) {
    args.push("--ignore-unsafe-cert");
  }
  if (installOptions.memoryIncludeCache) {
    args.push("--memory-include-cache");
  }
  if (installOptions.getIpAddrFromNic) {
    args.push("--get-ip-addr-from-nic");
  }
  if (installOptions.enableGpu) {
    args.push("--gpu");
  }
  // Rust 精简版只有 Linux 二进制；其他平台忽略该选项
  if (installOptions.rustAgent && selectedPlatform === "linux") {
    args.push("--install-variant", "rust");
  }
  const ghproxy = installOptions.ghproxy.trim();
  if (enableGhproxy && ghproxy) {
    const finalUrl = (
      ghproxy.startsWith("http") ? ghproxy : `http://${ghproxy}`
    ).replace(/\/+$/, "");
    args.push(`--install-ghproxy`);
    args.push(finalUrl);
  }
  const installDir = installOptions.dir.trim();
  if (enableCustomDir && installDir) {
    args.push(`--install-dir`);
    args.push(installDir);
  }
  const serviceName = installOptions.serviceName.trim();
  if (enableCustomServiceName && serviceName) {
    args.push(`--install-service-name`);
    args.push(serviceName);
  }
  const installVersion = installOptions.installVersion.trim();
  if (enableInstallVersion && installVersion) {
    args.push(`--install-version`);
    args.push(installVersion);
  }
  const includeNics = installOptions.includeNics.trim();
  if (enableIncludeNics && includeNics) {
    args.push(`--include-nics`);
    args.push(includeNics);
  }
  const excludeNics = installOptions.excludeNics.trim();
  if (enableExcludeNics && excludeNics) {
    args.push(`--exclude-nics`);
    args.push(excludeNics);
  }
  const includeMountpoints = installOptions.includeMountpoints.trim();
  if (enableIncludeMountpoints && includeMountpoints) {
    args.push(`--include-mountpoint`);
    args.push(includeMountpoints);
  }
  if (enableInterval) {
    const intervalVal = Number.parseFloat(
      (installOptions.interval || "").trim()
    );
    args.push("-i");
    args.push(
      Number.isFinite(intervalVal) && intervalVal >= 1
        ? String(intervalVal)
        : "1"
    );
  }
  if (enableMonthRotate) {
    const rotateVal = (installOptions.monthRotate || "").trim() || "1";
    args.push(`--month-rotate`);
    args.push(rotateVal);
  }

  let finalCommand = "";
  switch (selectedPlatform) {
    case "linux":
      // 从控制器下载 install.sh，并用 KOMARI_DL_BASE 让其直接取控制器的二进制与校验。
      finalCommand =
        `wget -qO- ${quoteShellArg(`${controllerBase}/install.sh`)} | ` +
        `sudo KOMARI_DL_BASE=${quoteShellArg(controllerBase)} bash -s -- ` +
        quoteShellArgs(args);
      break;
    case "windows":
      finalCommand =
        `powershell.exe -NoProfile -ExecutionPolicy Bypass -Command ` +
        // 不使用 $env:，这样整条指令粘贴到 cmd 或 PowerShell 都不会被外层提前展开。
        `"[Environment]::SetEnvironmentVariable('KOMARI_DL_BASE',${quotePowerShellArg(controllerBase)});` +
        ` iwr ${quotePowerShellArg(`${controllerBase}/install.ps1`)}` +
        ` -UseBasicParsing -OutFile 'install.ps1'; &` +
        ` '.\\install.ps1'`;
      args.forEach((arg) => {
        finalCommand += ` ${quotePowerShellArg(arg)}`;
      });
      finalCommand += `"`;
      break;
    case "macos":
      finalCommand =
        `KOMARI_DL_BASE=${quoteShellArg(controllerBase)} ` +
        `zsh <(curl -sL ${quoteShellArg(`${controllerBase}/install.sh`)}) ` +
        quoteShellArgs(args);
      break;
    case "docker": {
      // Docker 运行时不支持安装脚本专用参数，剔除它们及其取值
      const installOnlyFlags = [
        "--install-ghproxy",
        "--install-dir",
        "--install-service-name",
        "--install-version",
      ];
      const dockerArgs: string[] = [];
      for (let i = 0; i < args.length; i++) {
        if (installOnlyFlags.includes(args[i])) {
          i++; // 跳过该标志的取值
          continue;
        }
        dockerArgs.push(args[i]);
      }
      // 自动发现会在 /app/auto-discovery.json 写入注册得到的 uuid/token，
      // 通过 bind mount 持久化该文件，容器更新重建后复用同一身份，避免重复注册。
      // 注意：文件挂载要求宿主机上文件已存在，否则 Docker 会将其创建为目录。
      finalCommand = persistAutoDiscovery
        ? `touch .komari-auto-discovery.json && ` +
          `docker run -d --name komari-agent --restart=always ` +
          `-v .komari-auto-discovery.json:/app/auto-discovery.json ` +
          `ghcr.io/${OWNED_AGENT_REPOSITORY}:latest ` +
          quoteShellArgs(dockerArgs)
        : `docker run -d --name komari-agent --restart=always ` +
          `ghcr.io/${OWNED_AGENT_REPOSITORY}:latest ` +
          quoteShellArgs(dockerArgs);
      break;
    }
  }
  return finalCommand;
}

/** 复制到剪贴板并提示成功；失败只记到控制台 */
export async function copyText(text: string, successMessage: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(successMessage);
  } catch (err) {
    console.error("Failed to copy text: ", err);
  }
}
