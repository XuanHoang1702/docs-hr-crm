// Writes the OpenAPI files in this folder. Edit here, then run: node build.mjs
// One self-contained file per resource (Apidog imports a file on its own, so none of them
// refers to another), plus hr-crm.all.json with everything.
// Covers the endpoints the backend has today (docs/api/api-contract.md, "Đã có"); the shapes
// follow hr_crm_be/pkg/entities.
import { writeFileSync } from 'node:fs'

const str = (description, extra = {}) => ({ type: 'string', ...(description ? { description } : {}), ...extra })
const text = (description, example) => str(description, { maxLength: 255, ...(example ? { example } : {}) })
const uuid = (description) => str(description, { format: 'uuid' })
const date = (description) => str(description, { format: 'date', example: '2026-12-07' })
const instant = (description) => str(description, { format: 'date-time', example: '2026-12-07T06:50:31.519896Z' })
const time = (description, example) => str(`${description} Dạng HH:MM:SS; khi gửi lên HH:MM cũng được nhận.`, { example })
const int = (description, extra = {}) => ({ type: 'integer', description, ...extra })
const oneOf = (values, description) => str(description, { enum: values })
const nullable = (schema) => ({ ...schema, nullable: true })
const ref = (name) => ({ $ref: `#/components/schemas/${name}` })
const nullableRef = (name, description) => ({ allOf: [ref(name)], nullable: true, description })
const object = (properties, required = Object.keys(properties)) => ({ type: 'object', properties, required, additionalProperties: false })

const SHARED = {
  Reference: object({ id: uuid(), code: str('', { example: 'Q7' }), name: str('', { example: 'Aura Quận 7' }) }),
  Account: { ...object({ id: uuid(), name: str('', { example: 'Nguyễn Thị Mai Anh' }), email: str('', { example: 'maianh@example.com' }) }), description: 'Bản rút gọn của một tài khoản mà bản ghi khác trỏ tới.' },
  Pagination: object({ page: int('Trang hiện tại, từ 1.', { example: 1 }), page_size: int('Số dòng mỗi trang.', { example: 20 }), total: int('Tổng số dòng khớp bộ lọc.', { example: 3 }) }),
  Error: object({
    success: { type: 'boolean', enum: [false] },
    status: int('Mã HTTP.', { example: 400 }),
    code: str('Mã lỗi; client rẽ nhánh theo trường này.', { example: 'COMMON_BAD_REQUEST' }),
    message: str('Mô tả cho lập trình viên, tiếng Anh.', { example: 'name is required' }),
  }),
}

const errors = {
  400: ['COMMON_BAD_REQUEST', 'JSON hỏng, thiếu trường, có trường lạ, giá trị sai, id không phải uuid, bản ghi được tham chiếu không tồn tại, hoặc PATCH không có trường nào.'],
  401: ['COMMON_UNAUTHORIZED', 'Chưa đăng nhập, token hết hạn hoặc đã bị thay, phiên đã đăng xuất, tài khoản bị khoá.'],
  403: ['COMMON_FORBIDDEN', 'Vai trò của tài khoản thiếu quyền cho việc này, hoặc việc này nằm ngoài phạm vi dữ liệu của tài khoản.'],
  404: ['COMMON_NOT_FOUND', 'Không có bản ghi với id đó.'],
  409: ['COMMON_CONFLICT', 'Trùng mã, đang được dùng, khoảng ngày chồng nhau, hoặc trạng thái hiện tại không cho phép. `message` nói rõ trường hợp nào.'],
  429: ['COMMON_TOO_MANY_REQUESTS', 'Vượt giới hạn số request; chờ rồi thử lại.'],
  503: ['COMMON_SERVICE_UNAVAILABLE', 'Dịch vụ AI chưa được cấu hình hoặc không trả lời; thử lại sau.'],
}
const failure = (...codes) => Object.fromEntries(codes.map((status) => {
  const [code, description] = errors[status]
  return [status, { description, content: { 'application/json': { schema: ref('Error'), example: { success: false, status, code, message: '…' } } } }]
}))
const envelope = (status, data, paged) => ({
  description: 'Thành công.',
  content: { 'application/json': { schema: object({ success: { type: 'boolean', enum: [true] }, status: int('Mã HTTP.', { example: status }), data, ...(paged ? { pagination: ref('Pagination') } : {}) }) } },
})
const json = (schema) => ({ required: true, content: { 'application/json': { schema } } })
const query = (name, schema, description) => ({ name, in: 'query', required: false, schema, description })
const ID = { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' }, description: 'Id công khai (uuid) của bản ghi.' }
const PAGING = [
  query('page', { type: 'integer', minimum: 1, default: 1 }, 'Trang, từ 1.'),
  query('page_size', { type: 'integer', minimum: 1, maximum: 100, default: 20 }, 'Số dòng mỗi trang, tối đa 100.'),
]
const Q = (fields) => query('q', { type: 'string' }, `Tìm gần đúng theo ${fields}: không cần dấu, gõ một phần, sai vài ký tự vẫn ra.`)
const partial = (schema, extra = {}) => ({ type: 'object', minProperties: 1, additionalProperties: false, properties: { ...schema.properties, ...extra }, description: 'Chỉ gửi trường cần đổi. Trường được phép trống thì gửi null để xoá giá trị.' })

/**
 * The five operations every resource shares. `r`: { path, tag, folder, name (Vietnamese, lower case), schema,
 * create, update?, filters?, resource (permission prefix), remove ('status' text or false), notes? per operation
 * (list, get, create, update), row? (schema of a list row, when the list returns less than the full record) }.
 */
function crud(r) {
  const one = ref(r.schema)
  const op = (summary, extra) => ({ tags: [r.tag], 'x-apidog-folder': r.folder, summary, ...extra })
  const who = `Quyền: \`${r.resource}.read\` để xem, \`${r.resource}.write\` để tạo, sửa, xoá.`
  const item = {
    get: op(`Xem một ${r.name}`, { operationId: `get${r.schema}`, description: [who, r.notes?.get].filter(Boolean).join(' '), parameters: [ID], responses: { 200: envelope(200, one), ...failure(400, 401, 403, 404, 429) } }),
    patch: op(`Sửa ${r.name}`, {
      operationId: `update${r.schema}`, description: [who, r.notes?.update].filter(Boolean).join(' '), parameters: [ID],
      requestBody: json(r.update ?? partial(r.create)), responses: { 200: envelope(200, one), ...failure(400, 401, 403, 404, 409, 429) },
    }),
  }
  if (r.remove !== false) {
    item.delete = op(`Xoá ${r.name}`, { operationId: `delete${r.schema}`, description: `${who} ${r.remove}`, parameters: [ID], responses: { 200: envelope(200, one), ...failure(400, 401, 403, 404, 409, 429) } })
  }
  return {
    [r.path]: {
      get: op(`Danh sách ${r.name}`, { operationId: `list${r.schema}`, description: [who, r.notes?.list].filter(Boolean).join(' '), parameters: [...(r.filters ?? []), ...PAGING], responses: { 200: envelope(200, { type: 'array', items: r.row ? ref(r.row) : one }, true), ...failure(400, 401, 403, 429) } }),
      post: op(`Tạo ${r.name}`, { operationId: `create${r.schema}`, description: [who, r.notes?.create].filter(Boolean).join(' '), requestBody: json(r.create), responses: { 201: envelope(201, one), ...failure(400, 401, 403, 409, 429) } }),
    },
    [`${r.path}/{id}`]: item,
  }
}

const ACTIVE = ['active', 'inactive']
const statusFilter = (values) => query('status', { type: 'string', enum: values }, 'Lọc theo trạng thái.')
const ORG = 'Organization'
const ATT = 'Attendance'
const REQ = 'Request'

// ---- Organization ----

const branchFields = {
  code: text('Mã chi nhánh, không trùng.', 'Q7'),
  name: text('', 'Aura Quận 7'),
  address: nullable(text('')),
  timezone: str('Tên múi giờ IANA có thật.', { default: 'Asia/Ho_Chi_Minh' }),
  work_start_time: time('Giờ bắt đầu làm.', '09:00:00'),
  work_end_time: time('Giờ kết thúc, phải sau giờ bắt đầu.', '18:00:00'),
  break_minutes: int('Số phút nghỉ trưa.', { minimum: 0, example: 60 }),
  work_weekdays: { type: 'array', minItems: 1, items: { type: 'integer', minimum: 1, maximum: 7 }, description: 'Các thứ làm việc, 1 (thứ Hai) đến 7 (Chủ nhật).', example: [1, 2, 3, 4, 5, 6] },
  late_grace_minutes: int('Số phút được trễ mà không tính trễ.', { minimum: 0, example: 5 }),
  early_leave_grace_minutes: int('Số phút được về sớm mà không tính.', { minimum: 0, example: 0 }),
  absent_after_minutes: int('Quá bao nhiêu phút sau giờ bắt đầu mà chưa chấm vào thì coi là vắng (có thể nghỉ đột xuất). Phải lớn hơn late_grace_minutes.', { minimum: 1, maximum: 720, default: 60, example: 60 }),
  support_wait_minutes: int('Yêu cầu hỗ trợ của chi nhánh chờ người bao nhiêu phút, tính từ lúc tạo, rồi hết hạn; không quá giờ kết thúc làm việc của ngày cần người.', { minimum: 15, maximum: 1440, default: 120, example: 120 }),
}
const { break_minutes: _break, work_weekdays: _weekdays, absent_after_minutes: _absent, support_wait_minutes: _wait, ...branchSummaryFields } = branchFields
const MANAGER = nullableRef('Account', 'Tổng quản lý: tài khoản chưa xoá có vai trò phạm vi `branch` gắn với chi nhánh này (mỗi chi nhánh nhiều nhất một); null khi chưa có. Chỉ đọc: gán bằng `role_id` và `branch_id` trên /users.')
const branches = {
  file: 'branches', title: 'Chi nhánh',
  schemas: {
    Branch: object({ id: uuid(), ...branchFields, status: oneOf(ACTIVE), manager: MANAGER, created_at: instant(), updated_at: instant() }),
    BranchSummary: { ...object({ id: uuid(), ...branchSummaryFields, status: oneOf(ACTIVE), manager: MANAGER }), description: 'Một dòng của danh sách. Nghỉ trưa, thứ làm việc, ngưỡng vắng, thời gian chờ hỗ trợ và ngày tạo, ngày sửa có ở GET /branches/{id}.' },
  },
  paths: crud({
    path: '/branches', tag: 'Chi nhánh', folder: `${ORG}/Chi nhánh`, name: 'chi nhánh', schema: 'Branch', row: 'BranchSummary', resource: 'branch',
    create: object(branchFields, ['code', 'name', 'work_start_time', 'work_end_time', 'work_weekdays']),
    update: partial(object(branchFields), { status: oneOf(ACTIVE) }),
    filters: [statusFilter(ACTIVE), Q('mã và tên')],
    remove: 'Xoá mềm: ghi `deleted_at`, dòng không còn hiện qua API (xem lại trả 404) nhưng vẫn nằm trong database. Trả 409 nếu còn nhân viên đang làm, còn máy hoặc tài khoản chưa xoá.',
    notes: { update: 'Giá trị mới được kiểm tra cùng với giá trị đang lưu (chỉ đổi giờ ra thì vẫn so với giờ vào hiện tại). Tạm ngừng (`status: inactive`) trả 409 nếu còn nhân viên đang làm, máy đang bật hoặc tài khoản đang hoạt động (kể cả trưởng phòng phụ trách chi nhánh).' },
  }),
}

const codeName = (code, name) => ({ code: text('Mã, không trùng.', code), name: text('', name) })
const departments = {
  file: 'departments', title: 'Phòng ban',
  schemas: {
    Department: object({
      id: uuid(), ...codeName('CHUYEN_MON', 'Chuyên môn'), status: oneOf(ACTIVE),
      heads: { type: 'array', items: ref('DepartmentHead'), description: 'Trưởng phòng ở từng chi nhánh, xếp theo mã chi nhánh; mỗi chi nhánh nhiều nhất một; [] khi chưa có. Chỉ đọc: gán bằng `role_id` (vai trò phạm vi `department`), `department_id` và `branch_id` trên /users.' },
    }),
    DepartmentHead: { ...object({ branch: { ...ref('Reference'), description: 'Chi nhánh trưởng phòng phụ trách.' }, account: { ...ref('Account'), description: 'Tài khoản trưởng phòng, kể cả khi đang khoá.' } }), description: 'Trưởng phòng của phòng ban ở một chi nhánh.' },
  },
  paths: crud({
    path: '/departments', tag: 'Phòng ban', folder: `${ORG}/Phòng ban`, name: 'phòng ban', schema: 'Department', resource: 'department',
    create: object(codeName('CHUYEN_MON', 'Chuyên môn')),
    update: partial(object(codeName('CHUYEN_MON', 'Chuyên môn')), { status: oneOf(ACTIVE) }),
    filters: [statusFilter(ACTIVE), Q('mã và tên')],
    remove: 'Xoá mềm: ghi `deleted_at`, dòng không còn hiện qua API (xem lại trả 404) nhưng vẫn nằm trong database. Trả 409 nếu còn nhân viên đang làm, còn chức danh chưa xoá thuộc phòng ban, hoặc còn tài khoản chưa xoá làm trưởng phòng của phòng ban ở bất kỳ chi nhánh nào.',
    notes: { update: 'Tạm ngừng (`status: inactive`) trả 409 nếu còn nhân viên đang làm, còn chức danh chưa xoá thuộc phòng ban, hoặc còn tài khoản chưa xoá làm trưởng phòng của phòng ban.' },
  }),
}

const positionFields = {
  ...codeName('BS', 'Bác sĩ'),
  department_id: nullable(uuid('Phòng ban của chức danh: phải tồn tại và đang hoạt động (400); PATCH giữ được phòng ban đã tạm ngừng nếu chức danh đang thuộc nó. Bỏ trống hay null: dùng chung cho mọi phòng ban.')),
  is_manager: { type: 'boolean', description: 'Chức danh quản lý (ví dụ Trưởng nhóm): yêu cầu hỗ trợ không xin chức danh này, người giữ nó không được cho mượn. Bỏ trống khi tạo: false.' },
}
const positions = {
  file: 'positions', title: 'Chức danh',
  schemas: { Position: object({ id: uuid(), ...codeName('BS', 'Bác sĩ'), department: nullableRef('Reference', 'Phòng ban mà nhân viên của nó giữ chức danh này; null: dùng chung cho mọi phòng ban.'), is_manager: { type: 'boolean', description: 'Chức danh quản lý: yêu cầu hỗ trợ không xin, người giữ không được cho mượn.' } }) },
  paths: crud({
    path: '/positions', tag: 'Chức danh', folder: `${ORG}/Chức danh`, name: 'chức danh', schema: 'Position', resource: 'position',
    create: object(positionFields, ['code', 'name']),
    filters: [query('department_id', { type: 'string', format: 'uuid' }, 'Chức danh của phòng ban này; chức danh dùng chung không có trong kết quả.'), query('is_manager', { type: 'boolean' }, 'true: chỉ chức danh quản lý; false: chỉ chức danh còn lại.'), Q('mã và tên')],
    remove: 'Xoá mềm: ghi `deleted_at`, dòng không còn hiện qua API (xem lại trả 404) nhưng vẫn nằm trong database. Trả 409 nếu còn nhân viên giữ chức danh này.',
    notes: {
      create: 'Phòng ban không tồn tại, đã xoá hoặc đã tạm ngừng trả 400. Nhân viên chỉ giữ được chức danh của phòng ban mình hoặc chức danh dùng chung.',
      update: '`department_id: null` đưa chức danh về dùng chung, luôn được. Chuyển chức danh vào một phòng ban (kể cả từ dùng chung) khi còn nhân viên chưa nghỉ việc của phòng ban khác giữ nó trả 409: đổi chức danh cho họ trước.',
    },
  }),
}

const EMPLOYEE_STATUS = ['active', 'on_leave', 'terminated']
const employeeFields = {
  code: text('Mã nhân viên, không trùng. Chỉ sửa được; khi tạo server tự sinh.', 'LE_TAN-3FA9C2'),
  full_name: text('', 'Nguyễn Thị Hồng Ánh'),
  phone: nullable(text('')),
  email: nullable(text('')),
  branch_id: uuid('Chi nhánh, phải đang hoạt động.'),
  department_id: uuid('Phòng ban, phải đang hoạt động.'),
  position_id: nullable(uuid('Chức danh: của phòng ban của nhân viên, hoặc dùng chung (400).')),
  hired_on: nullable(date('Ngày vào làm.')),
}
const employeePaths = crud({
  path: '/employees', tag: 'Nhân viên', folder: `${ORG}/Nhân viên`, name: 'nhân viên', schema: 'Employee', resource: 'employee',
  create: object(Object.fromEntries(Object.entries(employeeFields).filter(([name]) => name !== 'code')), ['full_name', 'branch_id', 'department_id']),
  update: partial(object(employeeFields), { status: oneOf(['active', 'on_leave'], 'Cho nghỉ việc thì dùng /terminate. Đặt `active` cho người đã nghỉ là nhận lại: `terminated_on` tự xoá.') }),
  filters: [query('branch_id', { type: 'string', format: 'uuid' }, 'Lọc theo chi nhánh. Chi nhánh ngoài phạm vi của tài khoản trả 403.'), query('department_id', { type: 'string', format: 'uuid' }, 'Lọc theo phòng ban. Tài khoản phạm vi `department` lọc phòng ban khác trả 403.'), query('position_id', { type: 'string', format: 'uuid' }, 'Lọc theo chức danh.'), query('hired_from', { type: 'string', format: 'date' }, 'Vào làm từ ngày này trở đi.'), query('hired_to', { type: 'string', format: 'date' }, 'Vào làm đến hết ngày này.'), statusFilter(EMPLOYEE_STATUS), Q('mã, họ tên, số điện thoại, email')],
  remove: false,
  notes: {
    list: 'Thu hẹp theo phạm vi của tài khoản: `branch` chỉ thấy chi nhánh mình, `department` (trưởng phòng) chỉ thấy phòng ban mình ở chi nhánh mình, `own` chỉ thấy chính mình.',
    get: 'Nhân viên ngoài phạm vi của tài khoản trả 404.',
    create: 'Tài khoản phạm vi `branch` chỉ tạo được trong chi nhánh của mình, phạm vi `department` chỉ tạo được trong phòng ban mình ở chi nhánh mình (403). Không gửi `code`: server tự sinh mã theo dạng `<mã phòng ban>-<6 số và chữ ngẫu nhiên>`, ví dụ `LE_TAN-3FA9C2`.',
    update: 'Đổi `branch_id` là điều chuyển hẳn, có hiệu lực ngay; lịch sử nằm trong nhật ký. Nhân viên đã nghỉ việc không đổi được chi nhánh (409 `EMPLOYEE_TERMINATED`). Đổi `department_id` mà chức danh hiện tại thuộc phòng ban cũ trả 400: gửi kèm `position_id` mới, hoặc null. Tài khoản phạm vi `branch` không đưa người ra khỏi chi nhánh mình, phạm vi `department` không đưa người ra khỏi phòng ban hay chi nhánh của mình (403).',
  },
})
const employees = {
  file: 'employees', title: 'Nhân viên',
  schemas: {
    Employee: object({
      id: uuid(), code: str('', { example: 'LE_TAN-3FA9C2' }), full_name: str(), phone: nullable(str()), email: nullable(str()),
      branch: ref('Reference'), department: ref('Reference'), position: nullableRef('Reference', 'null khi chưa có chức danh.'),
      hired_on: nullable(date()), terminated_on: nullable(date('Ngày làm việc cuối cùng.')), status: oneOf(EMPLOYEE_STATUS), created_at: instant(), updated_at: instant(),
    }),
  },
  paths: {
    ...employeePaths,
    '/employees/{id}/terminate': {
      post: {
        tags: ['Nhân viên'], 'x-apidog-folder': `${ORG}/Nhân viên`, summary: 'Cho nhân viên nghỉ việc', operationId: 'terminateEmployee',
        description: `Quyền: \`employee.write\`. Thay cho xoá: \`status\` thành \`terminated\`, hồ sơ còn nguyên. Ngày nghỉ không ở tương lai và không trước \`hired_on\`. Đã nghỉ rồi trả 409 \`EMPLOYEE_TERMINATED\`.`,
        parameters: [ID], requestBody: json(object({ terminated_on: date('Ngày làm việc cuối cùng.') })),
        responses: { 200: envelope(200, ref('Employee')), ...failure(400, 401, 403, 404, 409, 429) },
      },
    },
  },
}

const INTEGRATION = ['push', 'pull', 'vendor_db', 'file_import']
const deviceFields = {
  branch_id: uuid('Chi nhánh đặt máy, phải đang hoạt động.'),
  serial: text('Số serial, không trùng.', 'ZK-Q7-001'),
  vendor: nullable(text('')), model: nullable(text('')), name: nullable(text('', 'Máy cửa chính Q7')),
  integration: oneOf(INTEGRATION, 'Cách lấy dữ liệu từ máy.'),
}
const devices = {
  file: 'devices', title: 'Máy chấm công',
  schemas: {
    Device: object({
      id: uuid(), serial: str(), vendor: nullable(str()), model: nullable(str()), name: nullable(str()), integration: oneOf(INTEGRATION),
      branch: ref('Reference'), status: oneOf(ACTIVE), last_seen_at: nullable(instant('Lần cuối máy gửi dữ liệu.')), created_at: instant(),
    }),
  },
  paths: crud({
    path: '/devices', tag: 'Máy chấm công', folder: `${ORG}/Máy chấm công`, name: 'máy chấm công', schema: 'Device', resource: 'device',
    create: object(deviceFields, ['branch_id', 'serial', 'integration']),
    update: partial(object(deviceFields), { status: oneOf(ACTIVE) }),
    filters: [query('branch_id', { type: 'string', format: 'uuid' }, 'Lọc theo chi nhánh.'), query('integration', { type: 'string', enum: ['push', 'pull', 'vendor_db', 'file_import'] }, 'Lọc theo cách lấy dữ liệu.'), statusFilter(ACTIVE), Q('serial và tên')],
    remove: 'Xoá mềm: ghi `deleted_at`, dòng không còn hiện qua API (xem lại trả 404) nhưng vẫn nằm trong database. Trả 409 nếu máy còn ánh xạ mã.',
  }),
}

const mappingFields = {
  device_id: uuid('Máy chấm công.'),
  device_user_id: text('Mã của nhân viên trên máy đó.', '15'),
  employee_id: uuid('Nhân viên.'),
  effective_from: date('Có hiệu lực từ ngày.'),
  effective_to: nullable(date('Đến hết ngày; null là còn hiệu lực.')),
}
const mappings = {
  file: 'device-user-mappings', title: 'Gán mã trên máy chấm công',
  schemas: {
    MappedDevice: object({ id: uuid(), serial: str(), name: nullable(str()) }),
    DeviceUserMapping: object({ id: uuid(), device: ref('MappedDevice'), device_user_id: str(), employee: ref('Reference'), effective_from: date(), effective_to: nullable(date()) }),
  },
  paths: crud({
    path: '/device-user-mappings', tag: 'Gán mã máy', folder: `${ORG}/Gán mã máy`, name: 'gán mã máy', schema: 'DeviceUserMapping', resource: 'device',
    create: object(mappingFields, ['device_id', 'device_user_id', 'employee_id', 'effective_from']),
    filters: [query('device_id', { type: 'string', format: 'uuid' }, 'Lọc theo máy.'), query('employee_id', { type: 'string', format: 'uuid' }, 'Lọc theo nhân viên.'), query('active_on', { type: 'string', format: 'date' }, 'Chỉ lấy ánh xạ còn hiệu lực vào ngày này.'), Q('mã trên máy, mã và tên nhân viên')],
    remove: 'Xoá mềm: ghi `deleted_at`, dòng không còn hiện qua API (xem lại trả 404) nhưng vẫn nằm trong database.',
    notes: { create: 'Cùng một mã trên cùng một máy mà khoảng ngày chồng nhau trả 409.' },
  }),
}

const SCOPES = ['own', 'department', 'branch', 'all']
const PERMISSIONS = { type: 'array', items: str('', { example: 'employee.read' }), description: 'Mã quyền dạng `<tài nguyên>.<hành động>`, lấy từ GET /permissions. Mỗi quyền một lần; quyền nào cũng cần kèm `.read` của cùng tài nguyên.' }
const roleFields = {
  code: text('Mã vai trò, không trùng.', 'ke_toan'),
  name: text('', 'Kế toán'),
  description: nullable(text('')),
  scope: oneOf(SCOPES, 'Phạm vi dữ liệu: `own` chỉ nhân viên gắn với tài khoản, `department` phòng ban tài khoản làm trưởng phòng ở chi nhánh của tài khoản, `branch` chi nhánh của tài khoản, `all` mọi chi nhánh. `user.read`, `user.write`, `role.write` chỉ dành cho phạm vi `all` (400).'),
  permissions: PERMISSIONS,
}
const roles = {
  file: 'roles', title: 'Vai trò và quyền',
  schemas: {
    Role: object({ id: uuid(), ...roleFields, is_system: { type: 'boolean', description: 'Vai trò hệ thống (admin): luôn có mọi quyền; chỉ đổi được tên và mô tả; không xoá được.' } }),
    PermissionGroup: object({ group: oneOf(['organization', 'attendance', 'request', 'access']), permissions: { type: 'array', items: str('', { example: 'employee.read' }) } }),
  },
  paths: {
    '/permissions': {
      get: { tags: ['Vai trò và quyền'], 'x-apidog-folder': 'Access/Vai trò và quyền', summary: 'Danh mục quyền', operationId: 'listPermissions', description: 'Quyền: `role.read`. Mọi quyền một vai trò có thể có, chia nhóm. Do code định nghĩa, chỉ đọc.', responses: { 200: envelope(200, { type: 'array', items: ref('PermissionGroup') }), ...failure(401, 403, 429) } },
    },
    ...crud({
      path: '/roles', tag: 'Vai trò và quyền', folder: 'Access/Vai trò và quyền', name: 'vai trò', schema: 'Role', resource: 'role',
      create: object(roleFields, ['code', 'name', 'scope', 'permissions']),
      filters: [query('scope', { type: 'string', enum: SCOPES }, 'Lọc theo phạm vi dữ liệu.'), Q('mã và tên')],
      remove: 'Xoá mềm. Trả 409 với vai trò hệ thống, hoặc khi còn tài khoản hay bước duyệt đang dùng vai trò.',
      notes: {
        create: 'Chỉ cấp được quyền mà chính người gọi đang có (403).',
        update: '`permissions` gửi lên là thay cả tập. Chỉ thêm được quyền mà chính người gọi đang có (403). Trả 409 khi: sửa mã, phạm vi hay quyền của vai trò hệ thống; đổi sang `branch` mà còn tài khoản chưa có chi nhánh, hoặc mà một chi nhánh sẽ có hai tài khoản phạm vi `branch` (Tổng quản lý); đổi sang `own` mà còn tài khoản chưa gắn nhân viên; vai trò có phạm vi `department` mà còn tài khoản dùng nó chưa có phòng ban hoặc chưa có chi nhánh; đổi ra khỏi `department` khi còn tài khoản đang làm trưởng phòng; vai trò đang là người duyệt mà bỏ `request.approve` hoặc đổi sang `own`. Thay đổi có hiệu lực ở request kế tiếp của mọi tài khoản dùng vai trò.',
      },
    }),
  },
}
const USER_STATUS = ['active', 'locked']
const userFields = {
  email: text('Email đăng nhập, không trùng.', 'hr@example.com'),
  name: text('Tên hiển thị.'),
  password: str('Không response nào trả lại mật khẩu.', { minLength: 8, maxLength: 72, format: 'password' }),
  role_id: uuid('Vai trò, phải tồn tại. Chỉ gán được vai trò có tập quyền nằm trong tập quyền của người gọi.'),
  branch_id: nullable(uuid('Chi nhánh được xem; null là theo phạm vi của vai trò. Bắt buộc khi vai trò có phạm vi `branch` hoặc `department` (chi nhánh trưởng phòng phụ trách). Phải là null khi vai trò có `user.read`, `user.write`, `role.write` (400). Mỗi chi nhánh nhiều nhất một tài khoản có vai trò phạm vi `branch` (409).')),
  employee_id: nullable(uuid('Nhân viên gắn với tài khoản. Bắt buộc khi vai trò có phạm vi `own`.')),
  department_id: nullable(uuid('Phòng ban tài khoản làm trưởng phòng, tại `branch_id`. Bắt buộc khi vai trò có phạm vi `department`; phải là null với vai trò phạm vi khác (400). Không tồn tại hoặc đã xoá trả 400. Mỗi phòng ban ở mỗi chi nhánh nhiều nhất một trưởng phòng (409).')),
}
const USER_SCHEMA = object({
  id: uuid(), email: str('', { example: 'admin@example.com' }), name: str(), role: { ...ref('Reference'), description: 'Vai trò của tài khoản.' }, status: oneOf(USER_STATUS),
  employee: nullableRef('Reference', 'Nhân viên gắn với tài khoản.'), branch: nullableRef('Reference', 'Chi nhánh được xem; null là mọi chi nhánh.'),
  department: nullableRef('Reference', 'Phòng ban tài khoản làm trưởng phòng, tại `branch`; chỉ có khi vai trò có phạm vi `department`.'),
  last_login_at: nullable(instant()), created_at: instant(),
})
const users = {
  file: 'users', title: 'Tài khoản',
  schemas: { User: USER_SCHEMA },
  paths: crud({
    path: '/users', tag: 'Tài khoản', folder: `${ORG}/Tài khoản`, name: 'tài khoản', schema: 'User', resource: 'user',
    create: object(userFields, ['email', 'name', 'password', 'role_id']),
    update: partial(object(userFields), { status: oneOf(USER_STATUS) }),
    filters: [query('role_id', { type: 'string', format: 'uuid' }, 'Lọc theo vai trò.'), query('branch_id', { type: 'string', format: 'uuid' }, 'Tài khoản gắn với chi nhánh này.'), query('department_id', { type: 'string', format: 'uuid' }, 'Tài khoản làm trưởng phòng của phòng ban này.'), statusFilter(USER_STATUS), Q('email và tên')],
    remove: 'Xoá mềm: ghi `deleted_at`, dòng không còn hiện qua API (xem lại trả 404) nhưng vẫn nằm trong database. Tài khoản bị đăng xuất khỏi mọi thiết bị. Không ai tự xoá chính mình (409). Không xoá được tài khoản có vai trò nhiều quyền hơn người gọi (403), hay tài khoản admin đang hoạt động cuối cùng (409).',
    notes: {
      create: 'Vai trò phạm vi `department` cần cả `department_id` và `branch_id` (400). Mỗi phòng ban ở mỗi chi nhánh một trưởng phòng (409 `the department already has a head at this branch`), mỗi chi nhánh một tài khoản có vai trò phạm vi `branch` (Tổng quản lý), kể cả tài khoản đang khoá: người thứ hai trả 409.',
      update: 'Đổi mật khẩu hoặc khoá thì tài khoản bị đăng xuất khỏi mọi thiết bị ngay. Không ai tự đổi vai trò hay tự khoá chính mình (409). Không sửa được tài khoản có vai trò nhiều quyền hơn người gọi (403). Luôn còn ít nhất một tài khoản admin đang hoạt động (409). Mỗi phòng ban ở mỗi chi nhánh một trưởng phòng, mỗi chi nhánh một Tổng quản lý (409); chỉ xét khi tài khoản nhận vị trí mới. Đổi sang vai trò không có phạm vi `department` thì gửi kèm `department_id: null` (400).',
    },
  }),
}

// ---- Attendance ----

const holidayFields = { holiday_date: date('Mỗi ngày chỉ có một dòng.'), name: text('', 'Quốc khánh') }
const holidays = {
  file: 'holidays', title: 'Ngày lễ',
  schemas: { Holiday: object({ id: uuid(), ...holidayFields }) },
  paths: crud({
    path: '/holidays', tag: 'Ngày lễ', folder: `${ATT}/Ngày lễ`, name: 'ngày lễ', schema: 'Holiday', resource: 'holiday',
    create: object(holidayFields), filters: [query('year', { type: 'integer', example: 2027 }, 'Lọc theo năm.'), query('from', { type: 'string', format: 'date' }, 'Từ ngày này trở đi.'), query('to', { type: 'string', format: 'date' }, 'Đến hết ngày này.'), Q('tên ngày lễ')], remove: 'Xoá mềm: ghi `deleted_at`, dòng không còn hiện qua API (xem lại trả 404) nhưng vẫn nằm trong database. Sau đó tạo lại được cùng ngày.',
  }),
}

const PERIOD_STATUS = ['open', 'manager_review', 'closed']
const periodFields = { name: text('', 'T12/2026'), start_date: date('Ngày đầu kỳ.'), end_date: date('Ngày cuối kỳ, tính cả ngày này.') }
const periods = {
  file: 'attendance-periods', title: 'Kỳ công',
  schemas: { AttendancePeriod: object({ id: uuid(), ...periodFields, status: oneOf(PERIOD_STATUS), closed_at: nullable(instant('Lúc chốt kỳ.')) }) },
  paths: crud({
    path: '/attendance-periods', tag: 'Kỳ công', folder: `${ATT}/Kỳ công`, name: 'kỳ công', schema: 'AttendancePeriod', resource: 'period',
    create: object(periodFields), filters: [statusFilter(PERIOD_STATUS), query('year', { type: 'integer', example: 2027 }, 'Kỳ có ít nhất một ngày trong năm này.'), Q('tên kỳ')],
    remove: 'Xoá mềm: ghi `deleted_at`, dòng không còn hiện qua API (xem lại trả 404) nhưng vẫn nằm trong database. Chỉ xoá được kỳ đang `open` (kỳ khác trả 409); trả 409 nếu kỳ đã có ngày công hoặc bảng công.',
    notes: { create: 'Kỳ mới ở trạng thái `open`. Hai kỳ chồng ngày trả 409.', update: 'Chỉ sửa được kỳ đang `open` (kỳ khác trả 409).' },
  }),
}

const VERIFY_TYPES = ['fingerprint', 'face', 'card', 'password', 'manual', 'other']
const PUNCH_SOURCES = ['push', 'pull', 'vendor_db', 'file_import', 'manual']
const PUNCH = object({
  id: uuid(), device_serial: str('Serial máy gửi lên, giữ nguyên.', { example: 'SIM-Q1' }), device_user_id: str('Mã của nhân viên trên máy.', { example: 'SKIN0001' }),
  punched_at: instant('Giờ chấm theo máy.'), verify_type: nullable(oneOf(VERIFY_TYPES)), source: oneOf(PUNCH_SOURCES), source_file: nullable(str('Tên file gốc khi lượt chấm đến từ file.')),
  device: nullableRef('Reference', 'Máy (code là serial); null khi máy chưa khai báo hoặc đã xoá.'),
  branch: nullableRef('Reference', 'Chi nhánh của máy: nơi chấm.'),
  employee: nullableRef('Reference', 'Nhân viên; null khi mã trên máy chưa được gán.'),
})
const punches = {
  file: 'punches', title: 'Lượt chấm',
  schemas: { Punch: PUNCH },
  paths: {
    '/punches': {
      get: {
        tags: ['Lượt chấm'], 'x-apidog-folder': `${ATT}/Lượt chấm`, summary: 'Danh sách lượt chấm', operationId: 'listPunches',
        description: 'Quyền: `punch.read`. Lượt chấm thô như máy gửi lên, mới nhất trước; chỉ đọc, không sửa không xoá. Ngày của một lượt là ngày tại chi nhánh của máy. Thu hẹp theo phạm vi của tài khoản (theo nhân viên): `branch` chỉ thấy nhân viên chi nhánh mình, `department` chỉ thấy phòng ban mình ở chi nhánh mình, `own` chỉ thấy chính mình; lượt chấm chưa gán nhân viên chỉ phạm vi `all` thấy.',
        parameters: [
          { ...query('from', { type: 'string', format: 'date' }, 'Từ ngày (bắt buộc).'), required: true },
          { ...query('to', { type: 'string', format: 'date' }, 'Đến hết ngày (bắt buộc); cách `from` tối đa 62 ngày.'), required: true },
          query('branch_id', { type: 'string', format: 'uuid' }, 'Chi nhánh của máy.'), query('employee_id', { type: 'string', format: 'uuid' }, 'Lọc theo nhân viên.'), ...PAGING,
        ],
        responses: { 200: envelope(200, { type: 'array', items: ref('Punch') }, true), ...failure(400, 401, 403, 429) },
      },
    },
  },
}

const ARRIVAL = ['pending', 'on_time', 'late', 'not_arrived', 'absent', 'day_off']
const DEPARTURE = ['none', 'working', 'left', 'left_early', 'missing_out']
const count = (description) => int(description, { minimum: 0, example: 1 })
const attendanceToday = {
  file: 'attendance-today', title: 'Bảng chấm công hôm nay',
  schemas: {
    PresenceRow: object({
      employee: ref('Reference'), department: ref('Reference'),
      check_in_at: nullable(instant('Lượt chấm đầu tiên trong ngày.')), check_out_at: nullable(instant('Lượt chấm cuối, khi có từ hai lượt trở lên.')),
      punch_count: count('Số lượt chấm trong ngày.'),
      arrival: oneOf(ARRIVAL, 'pending: chưa chấm, còn trong phút cho phép trễ. on_time, late: theo lượt đầu, so với giờ bắt đầu của chi nhánh nơi chấm. not_arrived: quá phút cho phép, chưa chấm. absent: quá absent_after_minutes chưa chấm, hoặc ngày đã qua. day_off: ngày nghỉ của chi nhánh hoặc ngày lễ.'),
      late_minutes: count('Số phút trễ, tính từ giờ bắt đầu; 0 khi không trễ.'),
      departure: oneOf(DEPARTURE, 'none: chưa chấm. working: mới chấm vào, ngày chưa hết. left, left_early: theo lượt cuối, so với giờ kết thúc của chi nhánh nơi chấm. missing_out: chỉ chấm vào và ngày đã hết.'),
      early_leave_minutes: count('Số phút về sớm; 0 khi không về sớm.'),
      support: nullableRef('SupportTag', 'Người được điều đi hỗ trợ trong ngày; null khi không.'),
    }),
    SupportTag: object({
      direction: oneOf(['out', 'in'], 'out: người của chi nhánh được điều đi chi nhánh khác. in: người chi nhánh khác được điều đến giúp; họ có thêm một dòng trên bảng của chi nhánh nhận, sau các dòng của chi nhánh.'),
      branch: { ...ref('Reference'), description: 'Chi nhánh bên kia: nơi đến giúp (out) hoặc nơi từ đó đến (in).' },
    }),
    Staffing: { ...object({
      department: ref('Reference'),
      min_staff: count('Mức tối thiểu của phòng ban ở chi nhánh; 0 khi không có.'),
      expected: count('Người của phòng ban phải đi làm ngày đó, kể cả người được điều đi.'),
      absent: count('Người của phòng ban bị tính vắng, không tính người được điều đi.'),
      lent_out: count('Người của phòng ban được điều đi chi nhánh khác.'),
      borrowed: count('Người chi nhánh khác được điều đến giúp phòng ban.'),
      available: count('expected − lent_out − absent + borrowed.'),
      shortfall: count('max(0, min_staff − available): còn thiếu bao nhiêu người. 0 vào ngày nghỉ.'),
      request: nullableRef('StaffingRequest', 'Yêu cầu hỗ trợ mới nhất của phòng ban ở chi nhánh trong ngày còn open, partially_filled hoặc filled; null khi không có.'),
    }), description: 'Số người của một phòng ban tại chi nhánh trong ngày, so với mức tối thiểu. Ngày nghỉ hay ngày lễ: mọi số đếm là 0.' },
    StaffingRequest: object({ id: uuid(), headcount: int('Số người cần.', { minimum: 1, maximum: 20, example: 2 }), assigned: count('Số người đang được điều tới.'), status: oneOf(['open', 'partially_filled', 'filled']) }),
    DayBoard: object({
      date: date('Ngày đang xem.'), branch: ref('Reference'), working_day: { type: 'boolean', description: 'Thứ làm việc của chi nhánh và không phải ngày lễ.' }, holiday: nullable(str('Tên ngày lễ.')),
      work_start_time: time('Giờ bắt đầu.', '09:00:00'), work_end_time: time('Giờ kết thúc.', '18:00:00'),
      late_grace_minutes: count(''), early_leave_grace_minutes: count(''), absent_after_minutes: count(''),
      summary: object({ expected: count('Số người phải làm (0 khi là ngày nghỉ).'), pending: count(''), on_time: count(''), late: count(''), not_arrived: count(''), absent: count(''), day_off: count('') }),
      rows: { type: 'array', items: ref('PresenceRow'), description: 'Theo phòng ban, rồi họ tên; người chi nhánh khác được điều đến (support.direction = in) nằm sau cùng.' },
      staffing: { type: 'array', items: ref('Staffing'), description: 'Mỗi phòng ban có mức tối thiểu ở chi nhánh hoặc có người trên bảng một dòng, trong phạm vi xem, xếp theo mã phòng ban; [] với phạm vi `own`.' },
    }),
  },
  paths: {
    '/attendance/today': {
      get: {
        tags: ['Hôm nay'], 'x-apidog-folder': `${ATT}/Hôm nay`, summary: 'Bảng chấm công của một chi nhánh trong một ngày', operationId: 'getDayBoard',
        description: 'Quyền: `attendance.read`. Ai phải làm (nhân viên đang làm, đã vào làm trước ngày đó), giờ vào, giờ ra và trạng thái từng người; người được điều đi, điều đến (`support`); số người từng phòng ban so với mức tối thiểu (`staffing`). Không phân trang. Tài khoản phạm vi `all` phải gửi `branch_id`; phạm vi `branch`, `department` luôn xem chi nhánh (và phòng ban) của mình, gửi nơi khác trả 403; phạm vi `own` chỉ thấy chính mình.',
        parameters: [query('branch_id', { type: 'string', format: 'uuid' }, 'Chi nhánh.'), query('department_id', { type: 'string', format: 'uuid' }, 'Chỉ một phòng ban.'), query('date', { type: 'string', format: 'date' }, 'Mặc định là hôm nay tại chi nhánh.')],
        responses: { 200: envelope(200, ref('DayBoard')), ...failure(400, 401, 403, 429) },
      },
    },
  },
}

const SIMULATED_DAY = object({
  employees: count('Số người phải làm ngày đó.'), punches: count('Số lượt chấm vừa ghi.'),
  duplicates: count('Số lượt đã có từ lần chạy trước (cùng ngày luôn sinh cùng lượt chấm).'), absent: count('Số người được cho vắng.'),
})
const WATCH_SUMMARY = object({
  branches: count('Số chi nhánh được theo dõi: đang hoạt động, có máy push hoặc pull đang bật.'),
  notifications: count('Số thông báo đã gửi về trễ, vắng, yêu cầu hệ thống tự tạo và yêu cầu hết hạn.'),
  requests_created: count('Số yêu cầu hỗ trợ hệ thống tự tạo.'),
  requests_adjusted: count('Số yêu cầu tự tạo được sửa lại headcount.'),
  requests_cancelled: count('Số yêu cầu tự tạo bị hệ thống tự huỷ vì đơn vị đã đủ người.'),
  requests_expired: count('Số yêu cầu hết hạn.'),
  arrivals: count('Số người được điều được ghi đã đến nhờ lượt chấm ở chi nhánh nhận.'),
})
const simOp = (summary, extra) => ({ tags: ['Máy chấm công giả lập'], 'x-apidog-folder': `${ATT}/Máy chấm công giả lập`, summary, ...extra })
const simulator = {
  file: 'simulator', title: 'Máy chấm công giả lập',
  schemas: { Punch: PUNCH, SimulatedDay: SIMULATED_DAY, WatchSummary: WATCH_SUMMARY },
  paths: {
    '/simulator/punches': {
      post: simOp('Chấm công giả lập cho một nhân viên', {
        operationId: 'simulatePunch',
        description: 'Quyền: `punch.import`. Chỉ có ở máy dev và server thử (`PUNCH_SIMULATOR=true`); production trả 404. Chấm ở máy ảo của chi nhánh nhân viên, hoặc của chi nhánh `branch_id` (người được điều đi hỗ trợ chấm ở nơi nhận). Lần đầu tạo máy ảo `SIM-<mã chi nhánh>` và gán mã nhân viên lên máy (ghi nhật ký), rồi ghi lượt chấm qua cùng đường nhận lượt chấm như máy thật (`source` = push). Trùng đúng thời điểm trả 409; thời điểm ở tương lai, quá 62 ngày, nhân viên đã nghỉ hoặc chưa vào làm, `branch_id` không tồn tại hoặc tạm ngừng trả 400.',
        requestBody: json(object({ employee_id: uuid(), punched_at: instant('Mặc định là bây giờ; làm tròn tới giây.'), verify_type: oneOf(VERIFY_TYPES.filter((t) => t !== 'manual'), 'Mặc định fingerprint.'), branch_id: uuid('Chi nhánh có máy ảo nhận lượt chấm; mặc định là chi nhánh của nhân viên. Phải tồn tại và đang hoạt động.') }, ['employee_id'])),
        responses: { 201: envelope(201, ref('Punch')), ...failure(400, 401, 403, 409, 429) },
      }),
    },
    '/simulator/days': {
      post: simOp('Tạo một ngày chấm công giả lập cho cả chi nhánh', {
        operationId: 'simulateDay',
        description: 'Quyền: `punch.import`. Chỉ có ở máy dev và server thử. Mỗi người phải làm: khoảng 70% đúng giờ, 20% trễ, 10% vắng; giờ ra có người về sớm, có người quên chấm ra. Chỉ ghi lượt chấm đã tới giờ; cùng ngày luôn sinh cùng lượt chấm nên chạy lại sau sẽ thêm các lượt mới tới giờ. Ngày ở tương lai, quá 62 ngày hoặc không phải ngày làm việc của chi nhánh trả 400.',
        requestBody: json(object({ branch_id: uuid(), date: date('Ngày tại chi nhánh.') })),
        responses: { 201: envelope(201, ref('SimulatedDay')), ...failure(400, 401, 403, 429) },
      }),
    },
    '/simulator/watch': {
      post: simOp('Chạy ngay một lượt tác vụ theo dõi chấm công', {
        operationId: 'runAttendanceWatch',
        description: 'Quyền: `punch.import`. Chỉ có ở máy dev và server thử. Không có body. Chạy ngay một lượt tác vụ theo dõi: báo trễ, báo vắng, tự xin người cho đơn vị thiếu người, ghi người được điều đã đến, cho yêu cầu quá hạn hết hạn. Chạy được cả khi tác vụ nền tắt (`ATTENDANCE_WATCH`). Việc nào đã làm trong ngày thì không làm lại. Chi tiết: docs/api/dispatch.md.',
        responses: { 200: envelope(200, ref('WatchSummary')), ...failure(401, 403, 429) },
      }),
    },
  },
}

// ---- Dispatch ----

const DIS = 'Dispatch'
const UUID_QUERY = { type: 'string', format: 'uuid' }

const staffingRuleFields = {
  branch_id: uuid('Chi nhánh, phải tồn tại và đang hoạt động (400).'),
  department_id: uuid('Phòng ban, phải tồn tại và đang hoạt động (400).'),
  min_staff: int('Số người ít nhất phòng ban cần có mặt ở chi nhánh mỗi ngày làm việc.', { minimum: 1, maximum: 500, example: 3 }),
}
const staffingRules = {
  file: 'staffing-rules', title: 'Mức tối thiểu',
  schemas: { StaffingRule: object({ id: uuid(), branch: ref('Reference'), department: ref('Reference'), min_staff: staffingRuleFields.min_staff }) },
  paths: crud({
    path: '/staffing-rules', tag: 'Mức tối thiểu', folder: `${DIS}/Mức tối thiểu`, name: 'mức tối thiểu', schema: 'StaffingRule', resource: 'staffing_rule',
    create: object(staffingRuleFields),
    update: object({ min_staff: staffingRuleFields.min_staff }),
    filters: [query('branch_id', UUID_QUERY, 'Lọc theo chi nhánh. Ngoài phạm vi của tài khoản trả 403.'), query('department_id', UUID_QUERY, 'Lọc theo phòng ban. Trưởng phòng lọc phòng ban khác trả 403.')],
    remove: 'Xoá mềm: ghi `deleted_at`, dòng không còn hiện qua API (xem lại trả 404) nhưng vẫn nằm trong database. Luôn được: không gì trỏ tới dòng này. Phòng ban không còn mức tối thiểu thì coi như 0: hệ thống không tự xin người cho nó.',
    notes: {
      list: 'Xếp theo mã chi nhánh rồi mã phòng ban. Phạm vi `branch` chỉ thấy chi nhánh mình, `department` (trưởng phòng) chỉ thấy phòng ban mình ở chi nhánh mình, `own` trả 403.',
      get: 'Ngoài phạm vi xem trả 404.',
      create: 'Mỗi phòng ban ở mỗi chi nhánh một dòng: đã có trả 409 `the department already has a minimum at this branch`. Đơn vị ngoài phạm vi ghi của tài khoản trả 403 (trưởng phòng chỉ ghi đơn vị mình).',
      update: 'Chỉ đổi được `min_staff`; chi nhánh và phòng ban của một dòng không đổi.',
    },
  }),
}

const SUPPORT_STATUS = ['open', 'partially_filled', 'filled', 'completed', 'expired', 'cancelled']
const HEADCOUNT = int('Số người cần.', { minimum: 1, maximum: 20, example: 2 })
const SUPPORT_ASSIGNMENT = object({
  id: uuid(), request_id: uuid('Yêu cầu hỗ trợ.'),
  employee: ref('Reference'),
  from_branch: { ...ref('Reference'), description: 'Chi nhánh cho người.' },
  to_branch: { ...ref('Reference'), description: 'Chi nhánh cần người, của yêu cầu.' },
  department: { ...ref('Reference'), description: 'Phòng ban của yêu cầu.' },
  work_date: date('Ngày của yêu cầu.'),
  assigned_by: nullableRef('Account', 'Tài khoản đã cho người đi; null khi tài khoản đó đã bị xoá.'),
  assigned_at: instant(),
  arrived_at: nullable(instant('Lúc đến: lượt chấm đầu tiên ở máy của chi nhánh nhận trong ngày, hoặc lúc bên nhận xác nhận tay; null khi chưa đến.')),
  arrival_source: nullable(oneOf(['punch', 'manual'], 'punch: lượt chấm ở chi nhánh nhận. manual: bên nhận xác nhận tay. null khi chưa đến.')),
})
const SUPPORT_REQUEST = object({
  id: uuid(),
  branch: { ...ref('Reference'), description: 'Chi nhánh cần người.' },
  department: { ...ref('Reference'), description: 'Phòng ban cần người.' },
  position: nullableRef('Reference', 'Chức danh cần; null: chức danh nào của phòng ban cũng được.'),
  work_date: date('Ngày cần người.'),
  headcount: HEADCOUNT,
  assigned: count('Số người đang được điều tới (chưa bị rút).'),
  arrived: count('Số người trong đó đã đến.'),
  reason: nullable(str('Lý do.')),
  status: oneOf(SUPPORT_STATUS, 'open: chưa ai được điều. partially_filled: đã điều một phần. filled: đủ người. completed: đủ người và mọi người đã đến. expired: tới expires_at mà chưa đủ người; người đã điều vẫn đi. cancelled: đã huỷ. Ba trạng thái cuối là đã kết thúc.'),
  origin: oneOf(['manual', 'auto'], 'manual: người tạo. auto: hệ thống tự tạo khi đơn vị thiếu người.'),
  expires_at: instant('Lúc hết hạn chờ: support_wait_minutes của chi nhánh cần người, tính từ lúc tạo, hoặc từ giờ bắt đầu làm của ngày work_date nếu xin trước cho ngày sau; không quá giờ kết thúc làm việc của ngày work_date. Quá lúc này yêu cầu không nhận thêm người.'),
  created_at: instant(),
  created_by: nullableRef('Account', 'Tài khoản tạo; null khi hệ thống tự tạo hoặc tài khoản đó đã bị xoá.'),
  cancel_reason: nullable(str('Lý do huỷ; null khi chưa huỷ hoặc huỷ không ghi lý do.')),
  assignments: { type: 'array', items: ref('SupportAssignment'), description: 'Người đang được điều tới yêu cầu, theo thứ tự điều; người đã rút không có ở đây.' },
})
const supportRequestFields = {
  branch_id: uuid('Chi nhánh cần người, phải tồn tại và đang hoạt động. Trưởng phòng bỏ trống: chi nhánh mình; tài khoản khác bắt buộc.'),
  department_id: uuid('Phòng ban cần người, phải tồn tại và đang hoạt động. Trưởng phòng bỏ trống: phòng ban mình; tài khoản khác bắt buộc.'),
  work_date: date('Ngày làm việc của chi nhánh (không phải thứ nghỉ, không phải ngày lễ), từ hôm nay đến 14 ngày tới tại chi nhánh, và giờ làm của ngày đó chưa hết.'),
  headcount: HEADCOUNT,
  position_id: nullable(uuid('Chức danh cần: của phòng ban hoặc dùng chung, không phải chức danh quản lý (400). Bỏ trống hay null: chức danh nào cũng được.')),
  reason: nullable(text('Lý do.', 'Hai kỹ thuật viên nghỉ ốm')),
}
const supportOp = (summary, extra) => ({ tags: ['Yêu cầu hỗ trợ'], 'x-apidog-folder': `${DIS}/Yêu cầu hỗ trợ`, summary, ...extra })
const supportRequests = {
  file: 'support-requests', title: 'Yêu cầu hỗ trợ',
  schemas: {
    SupportRequest: SUPPORT_REQUEST,
    SupportAssignment: SUPPORT_ASSIGNMENT,
    Suggestions: object({
      branch: { ...ref('Reference'), description: 'Chi nhánh cho người.' },
      min_staff: count('Mức tối thiểu của phòng ban ở chi nhánh cho người; 0 khi không có.'),
      expected: count('Người của phòng ban ở chi nhánh cho người phải đi làm ngày work_date.'),
      available: count('expected − lent_out − absent + borrowed, như trên bảng "Hôm nay".'),
      can_lend: count('Số người cho đi được mà vẫn giữ mức tối thiểu: max(0, available − min_staff).'),
      employees: { type: 'array', items: ref('SuggestedEmployee'), description: 'Ít đi hỗ trợ nhất trước, rồi theo tên. Có thể dài hơn can_lend.' },
    }),
    SuggestedEmployee: object({
      employee: ref('Reference'),
      position: nullableRef('Reference', 'null khi chưa có chức danh.'),
      arrival: oneOf(ARRIVAL, 'Trạng thái lúc vào ngày work_date; không bao giờ là absent, not_arrived hay day_off.'),
      recent_supports: count('Số lần được điều đi trong 30 ngày tính đến work_date.'),
    }),
  },
  paths: {
    ...crud({
      path: '/support-requests', tag: 'Yêu cầu hỗ trợ', folder: `${DIS}/Yêu cầu hỗ trợ`, name: 'yêu cầu hỗ trợ', schema: 'SupportRequest', resource: 'support_request',
      create: object(supportRequestFields, ['work_date', 'headcount']),
      update: partial(object({ headcount: HEADCOUNT, position_id: supportRequestFields.position_id, reason: supportRequestFields.reason })),
      filters: [
        statusFilter(SUPPORT_STATUS), query('branch_id', UUID_QUERY, 'Chi nhánh cần người.'),
        query('department_id', UUID_QUERY, 'Phòng ban cần người. Trưởng phòng lọc phòng ban khác trả 403.'),
        query('date_from', { type: 'string', format: 'date' }, 'work_date từ ngày này.'), query('date_to', { type: 'string', format: 'date' }, 'work_date đến hết ngày này.'),
        query('direction', { type: 'string', enum: ['outgoing', 'incoming'] }, 'outgoing: yêu cầu của nơi mình (đơn vị mình với trưởng phòng, chi nhánh mình với Tổng quản lý; kèm branch_id khác trả 403). incoming: yêu cầu của các chi nhánh khác mà mình có thể cho người. Tài khoản phạm vi `all` gửi trả 400.'),
      ],
      remove: 'Xoá mềm: ghi `deleted_at`, dòng không còn hiện qua API (xem lại trả 404) nhưng vẫn nằm trong database. Ở trạng thái nào cũng được, nhưng còn người được điều thì trả 409 (`people are assigned to the request`): huỷ trước. Yêu cầu hệ thống tự tạo bị xoá thì hôm đó không tạo lại.',
      notes: {
        list: 'Mới nhất trước theo work_date, rồi theo lúc tạo. Phạm vi `all`, `branch` thấy mọi yêu cầu; `department` (trưởng phòng) thấy yêu cầu của phòng ban mình ở mọi chi nhánh; `own` trả 403.',
        get: 'Ngoài phạm vi xem trả 404.',
        create: '`origin` là manual. Đơn vị ngoài phạm vi ghi trả 403 (trưởng phòng chỉ xin cho đơn vị mình). Hệ thống báo `support_requested` cho trưởng phòng cùng phòng ban ở các chi nhánh khác, trưởng phòng và Tổng quản lý bên cần người.',
        update: 'Bên cần người. Chỉ khi yêu cầu đang `open` hoặc `partially_filled` (409 `the request no longer takes changes`). `headcount` không nhỏ hơn số người đã điều (409). Trạng thái tính lại. Từ lúc sửa tay, hệ thống thôi tự chỉnh, tự huỷ yêu cầu.',
      },
    }),
    '/support-requests/{id}/cancel': {
      post: supportOp('Huỷ yêu cầu hỗ trợ', {
        operationId: 'cancelSupportRequest',
        description: 'Quyền: `support_request.write`, bên cần người. Body là JSON: gửi {} khi không ghi lý do. Huỷ được yêu cầu `open`, `partially_filled`, `filled` khi chưa ai đến; yêu cầu đã kết thúc (`completed`, `expired`, `cancelled`) hoặc đã có người đến trả 409. Người đã điều được rút về. Hệ thống báo `support_cancelled`. Yêu cầu tự tạo bị huỷ thì hôm đó không tạo lại.',
        parameters: [ID], requestBody: json({ type: 'object', additionalProperties: false, properties: { reason: nullable(text('Lý do huỷ.')) } }),
        responses: { 200: envelope(200, ref('SupportRequest')), ...failure(400, 401, 403, 404, 409, 429) },
      }),
    },
    '/support-requests/{id}/suggestions': {
      get: supportOp('Người có thể cho đi', {
        operationId: 'getSupportSuggestions',
        description: 'Quyền: `support_request.read`. Người của phòng ban yêu cầu ở một chi nhánh khác: có trên bảng ngày work_date, không absent, not_arrived hay day_off, chưa được điều đi đâu trong ngày, không giữ chức danh quản lý, đúng chức danh nếu yêu cầu có ghi. Kèm số người chi nhánh đó cho đi được mà vẫn giữ mức tối thiểu.',
        parameters: [ID, query('branch_id', UUID_QUERY, 'Chi nhánh cho người. Trưởng phòng, Tổng quản lý luôn là chi nhánh mình (gửi khác trả 403); tài khoản phạm vi `all` bắt buộc. Không được là chi nhánh cần người (400).')],
        responses: { 200: envelope(200, ref('Suggestions')), ...failure(400, 401, 403, 404, 429) },
      }),
    },
  },
}

const assignmentCreate = object({
  request_id: uuid('Yêu cầu hỗ trợ, phải đang open hoặc partially_filled (409). Không có hoặc ngoài phạm vi xem trả 400.'),
  employee_ids: { type: 'array', minItems: 1, maxItems: 20, uniqueItems: true, items: { type: 'string', format: 'uuid' }, description: '1 đến 20 nhân viên, mỗi người một lần, không quá số người yêu cầu còn thiếu. Cùng phòng ban của yêu cầu, cùng một chi nhánh khác chi nhánh cần người. Không ai giữ chức danh quản lý (400).' },
})
const assignmentCrud = crud({
  path: '/support-assignments', tag: 'Điều động', folder: `${DIS}/Điều động`, name: 'điều động', schema: 'SupportAssignment', resource: 'support_assignment',
  create: assignmentCreate,
  update: object({ arrived: { type: 'boolean', description: 'true: xác nhận đã đến (arrived_at là bây giờ, arrival_source là manual; đã đến rồi thì giữ nguyên). false: gỡ xác nhận tay; lượt đến do lượt chấm ghi thì không gỡ được (409).' } }),
  filters: [
    query('request_id', UUID_QUERY, 'Lọc theo yêu cầu hỗ trợ.'), query('employee_id', UUID_QUERY, 'Lọc theo nhân viên.'), query('from_branch_id', UUID_QUERY, 'Lọc theo chi nhánh cho người.'),
    query('date_from', { type: 'string', format: 'date' }, 'work_date từ ngày này.'), query('date_to', { type: 'string', format: 'date' }, 'work_date đến hết ngày này.'),
  ],
  remove: 'Rút người về: xoá mềm điều động (ghi `deleted_at`). Chỉ bên cho người (403). Người đã đến trả 409. Trạng thái yêu cầu tính lại; hệ thống báo `support_withdrawn` cho bên cần người và người bị rút.',
  notes: {
    list: 'Chỉ điều động chưa rút; mới nhất trước theo work_date, rồi theo lúc điều. Phạm vi `all`, `branch` thấy mọi điều động; `department` (trưởng phòng) thấy của phòng ban mình ở mọi chi nhánh; `own` chỉ thấy của chính mình.',
    get: 'Ngoài phạm vi xem trả 404.',
    update: 'Chỉ bên nhận người, tức đơn vị cần người (403). Trạng thái yêu cầu tính lại.',
  },
})
const supportAssignments = {
  file: 'support-assignments', title: 'Điều động',
  schemas: { SupportAssignment: SUPPORT_ASSIGNMENT, SupportRequest: SUPPORT_REQUEST },
  paths: {
    ...assignmentCrud,
    '/support-assignments': {
      ...assignmentCrud['/support-assignments'],
      post: {
        tags: ['Điều động'], 'x-apidog-folder': `${DIS}/Điều động`, summary: 'Cho người đi hỗ trợ', operationId: 'createSupportAssignments',
        description: 'Quyền: `support_assignment.write`, bên cho người. Trả 201 với cả yêu cầu hỗ trợ sau khi điều. Chi nhánh của những người được chọn phải trong phạm vi ghi của tài khoản (403; trưởng phòng chỉ cho người của đơn vị mình). Trả 400 khi: có người khác phòng ban của yêu cầu, ở nhiều chi nhánh, hoặc của chính chi nhánh cần người; có người đã nghỉ việc, đang on_leave hoặc chưa vào làm ngày đó; sai chức danh; absent, not_arrived hay day_off trên bảng ngày đó. Trả 409 khi: yêu cầu không còn open, partially_filled; nhiều người hơn số còn thiếu; có người đã được điều đi chỗ khác trong ngày; đơn vị cho người rơi xuống dưới mức tối thiểu (quá can_lend). Hệ thống báo `support_assigned`.',
        requestBody: json(assignmentCreate),
        responses: { 201: envelope(201, ref('SupportRequest')), ...failure(400, 401, 403, 409, 429) },
      },
    },
  },
}

const NOTIFICATION_KINDS = ['not_arrived', 'absent', 'support_requested', 'support_assigned', 'support_withdrawn', 'support_cancelled', 'support_expired']
const INBOX = 'Chỉ cần đăng nhập, không cần quyền. Chỉ thông báo của tài khoản đang dùng.'
const noteOp = (summary, extra) => ({ tags: ['Thông báo'], 'x-apidog-folder': `${DIS}/Thông báo`, summary, ...extra })
const ONE_NOTE = `${INBOX} Thông báo của tài khoản khác, hoặc đã xoá, trả 404.`
const notifications = {
  file: 'notifications', title: 'Thông báo',
  schemas: {
    Notification: object({
      id: uuid(),
      kind: oneOf(NOTIFICATION_KINDS, 'not_arrived, absent: người chưa đến, vắng (tác vụ theo dõi chấm công, mỗi chi nhánh một lần mỗi ngày). support_requested: có yêu cầu hỗ trợ mới. support_assigned: có người được cho đi. support_withdrawn: bên cho người rút một người. support_cancelled: yêu cầu bị huỷ. support_expired: yêu cầu hết hạn.'),
      title: str('', { example: '2 người vắng · Chăm sóc da Q1' }),
      body: str('', { example: 'Quá 10:00 chưa chấm công: Nguyễn Văn A, Trần Thị B.' }),
      subject: ref('NotificationSubject'),
      read_at: nullable(instant('Lúc đọc lần đầu; null khi chưa đọc.')),
      created_at: instant(),
    }),
    NotificationSubject: { ...object({ type: oneOf(['branch_day', 'support_request']), id: uuid('branch_day: chi nhánh. support_request: yêu cầu hỗ trợ.'), date: date('Ngày của bảng, hoặc work_date của yêu cầu.') }), description: 'Bấm vào thông báo thì mở gì. branch_day: bảng /attendance/today?branch_id=<id>&date=<date>. support_request: yêu cầu đó.' },
  },
  paths: {
    '/notifications': {
      get: noteOp('Danh sách thông báo', {
        operationId: 'listNotifications', description: `${INBOX} Mới nhất trước. Không có POST: chỉ hệ thống tạo thông báo.`,
        parameters: [query('unread', { type: 'boolean' }, 'true: chỉ thông báo chưa đọc.'), ...PAGING],
        responses: { 200: envelope(200, { type: 'array', items: ref('Notification') }, true), ...failure(400, 401, 429) },
      }),
    },
    '/notifications/unread-count': {
      get: noteOp('Số thông báo chưa đọc', { operationId: 'countUnreadNotifications', description: `${INBOX} Chuông trong web hỏi mỗi 30 giây.`, responses: { 200: envelope(200, object({ unread: count('Số thông báo chưa đọc.') })), ...failure(401, 429) } }),
    },
    '/notifications/read-all': {
      post: noteOp('Đánh dấu đã đọc tất cả', { operationId: 'readAllNotifications', description: `${INBOX} Không có body.`, responses: { 200: envelope(200, object({ updated: count('Số thông báo vừa chuyển sang đã đọc.') })), ...failure(401, 429) } }),
    },
    '/notifications/{id}': {
      get: noteOp('Xem một thông báo', { operationId: 'getNotification', description: ONE_NOTE, parameters: [ID], responses: { 200: envelope(200, ref('Notification')), ...failure(400, 401, 404, 429) } }),
      patch: noteOp('Đánh dấu đã đọc hay chưa đọc', {
        operationId: 'updateNotification', description: `${ONE_NOTE} Không ghi nhật ký.`, parameters: [ID],
        requestBody: json(object({ read: { type: 'boolean', description: 'true: ghi read_at, giữ lúc đọc lần đầu. false: read_at về null.' } })),
        responses: { 200: envelope(200, ref('Notification')), ...failure(400, 401, 404, 429) },
      }),
      delete: noteOp('Xoá thông báo', { operationId: 'deleteNotification', description: `${ONE_NOTE} Xoá mềm: ghi deleted_at. Không ghi nhật ký.`, parameters: [ID], responses: { 200: envelope(200, ref('Notification')), ...failure(400, 401, 404, 429) } }),
    },
  },
}

// ---- Request ----

const REQUEST_TYPES = ['missing_punch', 'late_explanation', 'overtime']
const APPROVER = uuid('Vai trò duyệt: phải tồn tại, có quyền `request.approve` và phạm vi khác `own`.')
const flows = {
  file: 'approval-flows', title: 'Luồng duyệt đơn',
  schemas: { ApprovalFlow: object({ id: uuid(), request_type: oneOf(REQUEST_TYPES), step: int('Thứ tự bước, từ 1, do server đánh số.', { example: 1 }), approver_role: { ...ref('Reference'), description: 'Vai trò duyệt ở bước này.' } }) },
  paths: crud({
    path: '/approval-flows', tag: 'Luồng duyệt đơn', folder: `${REQ}/Luồng duyệt đơn`, name: 'bước duyệt', schema: 'ApprovalFlow', resource: 'approval_flow',
    create: object({ request_type: oneOf(REQUEST_TYPES), approver_role_id: APPROVER }),
    update: object({ approver_role_id: APPROVER }),
    filters: [query('request_type', { type: 'string', enum: REQUEST_TYPES }, 'Lọc theo loại đơn.'), query('approver_role_id', { type: 'string', format: 'uuid' }, 'Lọc theo vai trò duyệt.')],
    remove: 'Xoá mềm: ghi `deleted_at`, dòng không còn hiện qua API (xem lại trả 404) nhưng vẫn nằm trong database. Chỉ xoá được bước cuối của loại đơn (bước khác trả 409), nên các bước luôn liền nhau.',
    notes: { create: 'Bước mới luôn nối vào cuối.', update: 'Chỉ đổi được vai trò duyệt.' },
  }),
}

// ---- Auth ----

const REFRESH_COOKIE = '__Host-hr_refresh'
const TOKENS = object({
  access_token: str('JWT, gửi trong header Authorization: Bearer. FE giữ trong bộ nhớ, không ghi vào localStorage.'),
  access_token_expires_at: instant(),
  refresh_token_expires_at: instant('Hạn của refresh token, nằm trong cookie `__Host-hr_refresh` chứ không trong body.'),
})
const cookieHeader = (description) => ({ 'Set-Cookie': { description, schema: str('', { example: `${REFRESH_COOKIE}=…; Path=/; Max-Age=604800; HttpOnly; Secure; SameSite=Strict` }) } })
/** 200 of every call that starts or renews a session: the access token in the body, the refresh token in an httpOnly cookie. */
const signedIn = {
  ...envelope(200, ref('AccessToken')),
  headers: {
    ...cookieHeader('Refresh token mới, HttpOnly: JavaScript của trang không đọc được. Dùng được đúng một lần.'),
    'Cache-Control': { description: 'Luôn là `no-store`.', schema: str('', { example: 'no-store' }) },
  },
}
const authOp = (summary, extra) => ({ tags: ['Đăng nhập'], 'x-apidog-folder': 'Đăng nhập', summary, ...extra })
const auth = {
  file: 'auth', title: 'Đăng nhập',
  schemas: {
    AccessToken: TOKENS, User: USER_SCHEMA,
    Me: { allOf: [ref('User'), object({ scope: oneOf(SCOPES, 'Phạm vi dữ liệu đang áp cho tài khoản: của vai trò; vai trò `all` thu hẹp về `branch` nếu tài khoản có gán chi nhánh. `department`: chỉ nhân viên của phòng ban tài khoản làm trưởng phòng, ở chi nhánh của tài khoản.'), permissions: { type: 'array', items: str('', { example: 'employee.read' }), description: 'Quyền của vai trò; vai trò hệ thống có mọi quyền. Tài khoản có `scope` khác `all` không có `user.read`, `user.write`, `role.write`, kể cả khi vai trò có.' } })] },
  },
  paths: {
    '/auth/login': {
      post: authOp('Đăng nhập', {
        operationId: 'login', security: [],
        description: '200 với access token và cookie refresh. Lỗi không cho biết email không tồn tại hay sai mật khẩu. Sai mật khẩu quá số lần cho phép (MAX_LOGIN_FAILURES) thì cặp email + IP đó bị từ chối 429 một thời gian.',
        requestBody: json(object({ email: str('', { format: 'email', example: 'admin@example.com' }), password: str('', { format: 'password' }) })),
        responses: { 200: signedIn, ...failure(400, 401, 429) },
      }),
    },
    '/auth/refresh': {
      post: authOp('Làm mới token', {
        operationId: 'refreshToken', security: [],
        description: 'Không có body: trình duyệt tự gửi cookie `__Host-hr_refresh`. Trả access token mới và đặt cookie mới; token cũ hết hiệu lực ngay. Gửi lại một refresh token đã dùng thì cả phiên bị xoá. Thiếu cookie hoặc bị từ chối: 401 và cookie bị xoá (`Max-Age=0`). FE gọi endpoint này cả khi mở trang, để lấy lại access token.',
        parameters: [{ name: REFRESH_COOKIE, in: 'cookie', required: true, schema: str(), description: 'Refresh token do server đặt; trình duyệt tự gửi.' }],
        responses: { 200: signedIn, ...failure(401, 429) },
      }),
    },
    '/auth/logout': {
      post: authOp('Đăng xuất', {
        operationId: 'logout', description: 'Kết thúc phiên của thiết bị đang gọi và xoá cookie refresh; các thiết bị khác không bị ảnh hưởng.',
        responses: { 200: { ...envelope(200, { nullable: true, description: 'Không có dữ liệu.' }), headers: cookieHeader('Xoá cookie: `Max-Age=0`.') }, ...failure(401, 429) },
      }),
    },
    '/auth/me': {
      get: authOp('Tài khoản đang dùng', { operationId: 'getMe', description: 'Kèm phạm vi dữ liệu và danh sách quyền, để giao diện biết ẩn hiện gì.', responses: { 200: envelope(200, ref('Me')), ...failure(401, 429) } }),
    },
  },
}

const BLOCKS = { type: 'array', minItems: 1, items: { type: 'object', required: ['type'], properties: { type: str('text, tool_use, tool_result, thinking…') }, additionalProperties: true }, description: 'Khối nội dung của một lượt trước, gửi lại nguyên vẹn như đã nhận.' }
const assistant = {
  file: 'assistant', title: 'Trợ lý AI',
  schemas: {
    ChatMessage: object({ role: oneOf(['user', 'assistant']), content: { oneOf: [str('Lời người dùng gõ.', { maxLength: 4000, example: 'Thêm chức danh Điều dưỡng, mã DD' }), BLOCKS] } }),
    ChatReply: object({ content: { ...BLOCKS, minItems: 0 }, stop_reason: nullable(str('tool_use: chạy các lời gọi API trong content rồi gửi kết quả lên; end_turn: xong; refusal, max_tokens: dừng và báo người dùng.', { example: 'tool_use' })) }),
  },
  paths: {
    '/assistant/messages': {
      post: {
        tags: ['Trợ lý AI'], 'x-apidog-folder': 'Assistant/Trợ lý AI', summary: 'Gửi cuộc trò chuyện, nhận lượt kế tiếp của trợ lý', operationId: 'assistantChat',
        description: 'Chỉ cần đăng nhập. Server không lưu hội thoại: mỗi lần gửi lại toàn bộ. Trợ lý trả về các lời gọi API (khối tool_use, tên api_request, input { method, path, body }) để client chạy bằng token của chính người dùng; thao tác ghi phải được người dùng đồng ý trước. Chi tiết: docs/api/assistant.md.',
        requestBody: json(object({ messages: { type: 'array', minItems: 1, maxItems: 200, items: ref('ChatMessage'), description: 'Bắt đầu và kết thúc bằng lượt của user.' } })),
        responses: { 200: envelope(200, ref('ChatReply')), ...failure(400, 401, 429, 503) },
      },
    },
  },
}

const AUDITED = ['branches', 'departments', 'positions', 'employees', 'users', 'roles', 'devices', 'device_user_mappings', 'holidays', 'approval_flows', 'attendance_periods', 'staffing_rules', 'support_requests', 'support_assignments']
const VIAS = ['user', 'assistant', 'system']
const auditOp = (summary, extra) => ({ tags: ['Nhật ký thao tác'], 'x-apidog-folder': 'Access/Nhật ký thao tác', summary, ...extra })
const auditLogs = {
  file: 'audit-logs', title: 'Nhật ký thao tác',
  schemas: {
    AuditLog: object({
      id: uuid(), created_at: instant('Lúc thao tác.'),
      actor: nullable(object({ id: uuid(), name: text('', 'Nguyễn Thị HR') })),
      via: oneOf(VIAS, 'user: người dùng tự thao tác. assistant: trợ lý AI làm theo lệnh của actor. system: hệ thống tự làm (tác vụ theo dõi chấm công); actor là null.'),
      entity: oneOf(AUDITED, 'Tên bảng.'), entity_id: nullable(uuid('Bản ghi bị đổi.')),
      action: str('create, update, delete, terminate, cancel (huỷ yêu cầu hỗ trợ), expire (yêu cầu hỗ trợ hết hạn).', { example: 'update' }), reason: nullable(text('Lý do, nếu thao tác yêu cầu.')),
      before: { type: 'object', nullable: true, additionalProperties: true, description: 'Bản ghi trước thay đổi; null khi tạo.' },
      after: { type: 'object', nullable: true, additionalProperties: true, description: 'Bản ghi sau thay đổi; null khi xoá.' },
    }),
  },
  paths: {
    '/audit-logs': {
      get: auditOp('Danh sách nhật ký thao tác', {
        operationId: 'listAuditLogs',
        description: 'Quyền: `audit_log.read`. Mới nhất trước. Chỉ đọc. Tài khoản phạm vi khác `all` chỉ thấy thao tác của chính mình.',
        parameters: [
          query('entity', { type: 'string', enum: AUDITED }, 'Lọc theo bảng.'), query('entity_id', { type: 'string', format: 'uuid' }, 'Lọc theo bản ghi bị đổi.'),
          query('actor_id', { type: 'string', format: 'uuid' }, 'Lọc theo tài khoản ra lệnh.'), query('via', { type: 'string', enum: VIAS }, 'Tự thao tác, qua trợ lý AI, hay hệ thống tự làm.'),
          query('from', { type: 'string', format: 'date' }, 'Từ ngày (giờ Việt Nam).'), query('to', { type: 'string', format: 'date' }, 'Đến ngày (giờ Việt Nam).'), ...PAGING,
        ],
        responses: { 200: envelope(200, { type: 'array', items: ref('AuditLog') }, true), ...failure(400, 401, 403, 429) },
      }),
    },
    '/audit-logs/{id}': {
      get: auditOp('Xem một dòng nhật ký', { operationId: 'getAuditLog', description: 'Quyền: `audit_log.read`.', parameters: [ID], responses: { 200: envelope(200, ref('AuditLog')), ...failure(400, 401, 403, 404, 429) } }),
    },
  },
}

// ---- Output ----

const MODULES = [auth, branches, departments, positions, employees, devices, mappings, users, roles, holidays, periods, punches, attendanceToday, simulator, staffingRules, supportRequests, supportAssignments, notifications, flows, assistant, auditLogs]

const document = (title, modules) => ({
  openapi: '3.0.3',
  info: {
    title, version: '0.1.0',
    description: 'API nhân sự và chấm công. Hệ thống chỉ xoá mềm: DELETE ghi deleted_at, không dòng nào bị xoá khỏi database. Mọi response theo khuôn { success, status, data } (danh sách thêm pagination); lỗi theo khuôn { success, status, code, message }. Chi tiết: docs/api/.',
  },
  servers: [
    { url: 'http://127.0.0.1:8081/api/v1', description: 'Backend chạy bằng docker compose (API_PORT trong hr_crm_be/.env)' },
    { url: 'http://localhost:5173/api/v1', description: 'Qua proxy của frontend (npm run dev)' },
  ],
  security: [{ bearerAuth: [] }],
  tags: [...new Set(modules.flatMap((m) => Object.values(m.paths).flatMap((p) => Object.values(p).flatMap((o) => o.tags))))].map((name) => ({ name })),
  paths: Object.assign({}, ...modules.map((m) => m.paths)),
  components: {
    securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT', description: 'access_token từ /auth/login.' } },
    schemas: { ...SHARED, ...Object.assign({}, ...modules.map((m) => m.schemas)) },
  },
})

const save = (file, doc) => writeFileSync(new URL(file, import.meta.url), `${JSON.stringify(doc, null, 2)}\n`)
for (const m of MODULES) save(`${m.file}.json`, document(`HR CRM – ${m.title}`, [m]))
save('hr-crm.all.json', document('HR CRM API', MODULES))
console.log(`${MODULES.length} files + hr-crm.all.json, ${MODULES.reduce((n, m) => n + Object.values(m.paths).reduce((k, p) => k + Object.keys(p).length, 0), 0)} operations`)
