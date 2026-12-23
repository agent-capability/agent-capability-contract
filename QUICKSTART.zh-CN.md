# 5 分钟给现有 OpenAPI 服务加上 ACC

这份指南会给一份已有 OpenAPI 文档添加一个 ACC 声明，并验证结果。完成
这个过程不需要先部署 ACC 运行时，也不要求修改业务系统代码。

作者校验器属于非规范性工具。ACC 规范正文和 OpenAPI Binding 仍然是最终
依据。

## 第一步：安装作者校验器

无需全局安装即可运行已发布的校验器：

```bash
npx --yes agent-capability-contract@1.0.7 validate ./openapi.yaml
```

也可以把校验器添加为项目开发依赖：

```bash
npm install --save-dev agent-capability-contract@1.0.7
```

该包要求使用 Node.js 20 或更高版本。

## 第二步：声明一个已有操作

在你的 OpenAPI 文档中找到一个 operation。只读接口通常适合作为第一个
接入对象：

```yaml
paths:
  /orders/{order_id}:
    get:
      operationId: getOrder
      parameters:
        - name: order_id
          in: path
          required: true
          schema: {type: string}
      x-agent-capability:
        version: 1
        enabled: true
        scope: order.read
        risk:
          level: low
        subject:
          required: true
        execution:
          readonly: true
      responses:
        '200':
          description: Order details
```

这段声明表示：该操作被显式开放给 Agent 入口；它属于 `order.read`
scope；风险等级为 low；调用必须绑定可信业务主体；操作本身只读。

它并不表示这个主体一定有权读取某个订单。最终授权仍然由业务系统判断。

当你希望保留声明、但不希望当前操作暴露给 Agent 时，使用
`enabled: false`。

## 第三步：验证 OpenAPI 文档

运行校验器：

```bash
npx acc-validate /你的绝对路径/openapi.yaml
```

在 CI 或其他开发者工具中使用 JSON 输出：

```bash
npx acc-validate \
  --format json \
  /你的绝对路径/openapi.yaml
```

当“整份文档没有任何 ACC 声明”也应该失败时，启用严格模式：

```bash
npx acc-validate \
  --strict \
  /你的绝对路径/openapi.yaml
```

退出码保持稳定：

| 退出码 | 含义 |
|---|---|
| `0` | 验证通过 |
| `1` | 至少一份文档失败，或严格模式将警告提升为失败 |
| `2` | 命令参数错误 |

## 第四步：只有输入已声明时，才添加条件审批

审批条件必须能解析到 OpenAPI parameter，或者 JSON 请求体中的某个属性：

```yaml
paths:
  /refunds:
    post:
      x-agent-capability:
        version: 1
        enabled: true
        scope: refund.create
        risk:
          level: high
        subject:
          required: true
        approval:
          when:
            - param: amount
              op: '>'
              value: 1000
      responses:
        '202':
          description: Request received
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [amount]
              properties:
                amount:
                  type: number
```

校验器会拒绝无法解析或存在歧义的条件路径，也会拒绝依赖 JSON 隐式类型
转换的比较值。

完整的 [订单服务示例](examples/openapi-order-service.yaml) 在同一份 OpenAPI
文档中演示了只读、写操作、条件审批、审计和禁用操作。

## 第五步：在本地评审契约变更

第一步本地安装后，可直接使用包内示例。在源码仓库中，先运行 `npm ci`，
设置 `examples=examples`，并将 `npx acc` 替换为 `npm run --silent acc --`。

```sh
examples=node_modules/agent-capability-contract/examples
npx acc explain "$examples/review/after.yaml" --operation requestRefund
npx acc diff "$examples/review/before.yaml" "$examples/review/after.yaml"
npx acc simulate "$examples/review/after.yaml" --operation requestRefund --args '{"priority":"urgent"}'
```

[变更前](examples/review/before.yaml)和[变更后](examples/review/after.yaml)的
示例刻意演示了约束放宽，请勿直接用于生产。包内的 `acc` 和 `acc-validate`
共用同一入口，原有校验命令及 JSON 报告保持兼容。

- **explain** 展示操作是否启用、scope、有效风险及其来源、主体要求、审批条件、
  审计敏感性和执行提示。未声明的字段显示为 unset。无条件审批优先，附加条件无法
  豁免审批。字符串和复合比较值按类型摘要展示，省略提示文案、示例和 Schema 默认值。
  对已确认可展示的样例，可加 `--show-values` 查看条件原值。问号表示可选输入。
  请求体摘要只列出直接属性，组合约束会在模拟时单独校验。
- **diff** 用 HTTP 方法和路径匹配同一服务的两个版本。示例中有五处值得复核的变化，
  包括新增导出操作、复用已有的 `customer.read`、下调风险、取消主体要求和取消逐次
  审批。操作迁移按删除和新增处理。仅比较完全相同的 scope，不推测前缀策略。
  单纯调换 ANY 条件或 `in` 成员顺序不会产生差异。输入约束变更或移除条件会提示
  人工复核，实际权限变化仍需另行判断。比较范围限于声明和输入结构，不检查线上路由
  或响应。在 CI 加 `--fail-on-review` 可让带 `review: true` 的变更返回失败。
- **simulate** 接收已按类型填写的 JSON 对象。用唯一的 operationId 或
  `--operation 'POST /refunds/request'` 选中操作。仅有一条声明时自动选择，
  不根据 scope 猜测。用 `--args` 传入模拟参数，默认为 `{}`，也可使用
  `--args-file file.json`。两种方式互斥。使用 `--args-file -` 从标准输入读取，
  避免参数进入命令历史。请使用模拟数据。工具不回显参数值。

可选的 `--scope-allowed true|false` 和 `--trusted-subject true|false` 表示假设的
上下文。操作禁用、scope 被拒或明确缺少必需的可信主体时，返回 `not_exposed`。
缺失上下文时可见性标为 `unknown`，审批仍可独立推演。即便显示 `eligible`，也没有
完成业务授权。所有命令均在本地执行，不调用业务接口、审批系统或模型。

| 变更后的退款申请参数 | 本地结果 |
|---|---|
| `{"priority":"urgent"}` | `approval_required`，缺少金额仍命中紧急条件 |
| `{"priority":"normal","amount":1000}` | `no_approval_intent`，未触发审批意图 |
| `{"priority":"normal","amount":1001}` | `approval_required`，金额超过阈值 |
| `{"priority":"normal"}` 或普通申请金额为 null | `indeterminate`，无法判定 |
| `{"priority":"urgent","amount":"1001"}` | `reject_invalid_arguments`，在判断条件前拒绝错误类型 |

工具记录全部命中及无法判断的条件下标，从 0 开始。无条件审批或任一命中优先。
没有命中且仍有条件无法比较时，返回 `indeterminate`，需要复核。缺失和 null 均不命中
`exists`。输入允许 null 时，相等性和集合成员比较将其视为 JSON 值。这些不完整输入的
处理规则仍在评审中。已发布向量中的 `allow` 只表示未触发审批意图。

### 试用业务后果评审

```sh
examples=node_modules/agent-capability-contract/examples
npx acc explain "$examples/effects/needs-review.yaml" --review-effects
npx acc explain "$examples/effects/contacts.yaml" --review-effects --fail-on-review
```

第一份文档通过 v1 校验，但有 7 条评审提示，包括敏感导出沿用 GET 默认低风险。
第二份文档通过评审。JSON 结果在每个能力的 `effect_review` 中列出提示，顶层
`review_count` 汇总数量。给 `diff` 加 `--review-effects` 还可检查操作级注解的变化。
该实验不改变校验、模拟或 ACC v1 的判断。详见[客户和退款示例](examples/effects/README.zh-CN.md)。

### 输入映射与退出码

OpenAPI 参数名和 JSON 请求体属性共用顶层对象，内嵌对象保留其层级。重名输入无法
唯一定位时会报错。请求体会单独按原生 Schema 校验，避免路径参数误入封闭对象。
分离参数后若没有请求体字段，可选请求体视为未提供，必需请求体按空对象校验。
工具不负责 HTTP 反序列化、隐式类型转换、填充默认值或验证 format。评审命令支持无环
的本地 JSON Pointer 引用。递归输入、远程引用和自定义解析上下文暂不支持。处理不可信
来源的文档时请隔离可读取的文件范围，本地引用可能指向其他目录。

`--format json` 在校验报告外分别输出 `capabilities`、`changes` 或 `simulation`。
文档无效时会停止评审，避免给出部分结果。疑似拼写错误只产生警告，不会自动纠正、
启用字段或拒绝其他未知扩展。加 `--strict` 让警告导致检查失败。

退出码 0 表示检查完成，包括明确不可见的结果。退出码 1 表示校验失败、参数不合法、
审批无法判定或未通过评审门槛。退出码 2 表示使用方式错误，包括无法读取模拟参数或
参数未采用 JSON 对象格式。不能依据退出码 0 判断业务操作已获授权。

## 这个工具会检查什么

- OpenAPI `3.0.x` 和 `3.1.x` 的 YAML 或 JSON 文档；
- `x-agent-capability` 是否放在 operation 层；
- ACC v1 声明结构；
- 当前文件和本地文件 `$ref`；
- OpenAPI parameter 与 JSON 请求体属性的输入映射；
- `approval.when.param` 能否解析、是否存在歧义；
- 比较操作符与 JSON Schema 类型是否兼容；
- 机器可读诊断和稳定退出码。

## 这个工具不声称什么

- 它不是完整的 OpenAPI 校验器或 Linter；
- 它不会拉取远程 `$ref`；
- 它不判断动态业务权限；
- 它不执行审批工作流或业务操作；
- 通过作者校验不等于获得 ACC 实现认证。

下一步可以阅读 [OpenAPI Binding](bindings/openapi.md) 和
[实现者指南](IMPLEMENTER_GUIDE.md)。
