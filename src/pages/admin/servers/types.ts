export type Platform = "linux" | "windows" | "macos" | "docker";

/** 安装选项（自动发现与一键部署共用） */
export type InstallOptions = {
  disableWebSsh: boolean;
  disableAutoUpdate: boolean;
  ignoreUnsafeCert: boolean;
  memoryIncludeCache: boolean;
  getIpAddrFromNic: boolean;
  enableGpu: boolean;
  /** 安装 Rust 精简版 Agent（仅 Linux：监控与 Ping，无远程控制） */
  rustAgent: boolean;
  ghproxy: string;
  dir: string;
  serviceName: string;
  includeNics: string;
  excludeNics: string;
  includeMountpoints: string;
  interval: string;
  monthRotate: string;
  installVersion: string;
};

export const DEFAULT_INSTALL_OPTIONS: InstallOptions = {
  disableWebSsh: false,
  disableAutoUpdate: false,
  ignoreUnsafeCert: false,
  memoryIncludeCache: false,
  getIpAddrFromNic: false,
  enableGpu: false,
  rustAgent: false,
  ghproxy: "",
  dir: "",
  serviceName: "",
  includeNics: "",
  excludeNics: "",
  includeMountpoints: "",
  interval: "",
  monthRotate: "",
  installVersion: "",
};
