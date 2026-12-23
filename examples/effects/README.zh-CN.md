# 如何评审敏感读取、批量操作和业务后果

[English](README.md)

查看一条脱敏记录和导出整组客户资料都可以用 GET，导出的副本却无法收回。
评审时先问“一次调用最多影响谁、会留下什么结果”，再核对风险、主体和审批声明。
以下等级是这组虚构服务的设计选择。ACC v1 没有规定所有导出都必须定为高风险。

## 先对比两份客户契约

在源码根目录执行 `npm ci`，再运行以下命令。这里只读取本地文件。

```sh
npm run --silent acc -- validate --strict examples/effects/needs-review.yaml
npm run --silent acc -- explain examples/effects/needs-review.yaml --review-effects
npm run --silent acc -- diff examples/effects/contacts.yaml examples/effects/needs-review.yaml --review-effects
npm run --silent acc -- explain examples/effects/contacts.yaml --review-effects --fail-on-review
```

[待复核版本](needs-review.yaml) 故意放松了控制，请勿部署。v1 结构校验通过，
第二条命令仍给出 7 条提示。第三条命令按方法和路径对比同一服务，能看到导出复用
单条查询的 scope、显式风险被删除和审批要求放宽。[参考版本](contacts.yaml) 没有触发这些提示。

| 操作 | 参考声明 | 服务端仍需核对 |
|---|---|---|
| `readContact` 查询一条脱敏资料 | `medium`，可信主体，敏感审计 | 记录归属、可见字段、脱敏 |
| `exportContacts` 导出一组资料 | 单独的 `contact.export`，`high`，每次审批 | 组内权限、导出上限、交付去向 |
| `sendNotices` 批量发送通知 | `high`，每次审批，请求限定 1 至 50 名接收者 | 触达授权、去重、重试和送达结果 |

## 用同一个金额测试四种退款动作

[退款示例](refunds.yaml) 使用单一币种的最小货币单位。审批条件只评估本次调用。

```sh
npm run --silent acc -- simulate examples/effects/refunds.yaml --operation requestRefund --args '{"order_id":"a1","amount_minor":100000}'
npm run --silent acc -- simulate examples/effects/refunds.yaml --operation requestRefund --args '{"order_id":"a1","amount_minor":100001}'
```

| 动作 | 业务后果 | `100000` | `100001` |
|---|---|---|---|
| `quoteRefund` | 只计算报价 | 无审批意图 | 无审批意图 |
| `requestRefund` | 建立可撤回的申请 | 无审批意图 | 需要审批 |
| `settleRefund` | 发起资金划转 | 需要审批 | 需要审批 |
| `settleBatch` | 一批 1 至 20 笔划转 | 整批审批 | 整批审批 |

批次参数用 `{"transfers":[{"order_id":"a1","amount_minor":100000}]}`。
任一笔参数无效会先拒绝整份输入。运行结果中的 `unknown` 表示没有提供可见性判断所需
的上下文。`no_approval_intent` 只说明本次未触发 ACC 审批。订单归属、剩余可退金额、
累计上限、重复提交和部分成功后的对账仍需服务端处理。

## 可选的业务后果描述

`x-acc-effect-preview` 与 `x-agent-capability` 并列写在 OpenAPI operation 上。
它是[实验性注解](../../schemas/experimental/effect-preview.schema.json)，可以完全省略。

```yaml
x-acc-effect-preview:
  kinds: [read, export]
  target: customer.contact
  cardinality: bulk
  data: sensitive
  reversibility: irreversible
  rationale: The recipient keeps a copy.
```

- `kinds` 可同时描述多种动作。`target` 填对象类别。禁止放入账户、地址或真实记录编号。
- `cardinality` 按一次调用可能影响的最大范围填写。一次传入一个分组也可能是 `bulk`。
  `data` 和 `reversibility` 分别描述数据敏感性和能否撤回。不清楚时可填 `unknown`。
- 可选的 `rationale` 仅供阅读源文件。CLI 不输出原文。请避免写入个人信息。
- `explain --review-effects` 报告当前问题。`diff --review-effects` 比较注解变化，
  仅修改理由记为信息。`--fail-on-review` 才会因复核项退出 1。`--strict` 仍只提升校验警告。
- `validate` 和 `simulate` 忽略注解。删去整段后，风险、主体、审批和审计要求都应完整保留。
  没有提示也不能证明服务实际执行了这些要求。
