import { ParamSchema } from '@likanug-console/contract'
import { describeTable, extractSchemaComments } from '@likanug-console/db-comments'

import { baseColumnComments } from '../columns.ts'
import { params } from './params.ts'

export const paramsComments = [
  describeTable(params, {
    table: '系统配置参数表',
    columns: {
      ...baseColumnComments,
      ...extractSchemaComments(ParamSchema),
    },
  }),
] as const
