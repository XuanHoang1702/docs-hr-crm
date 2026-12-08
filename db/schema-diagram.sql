-- HR CRM: tables and relationships, for diagram tools (PostgreSQL syntax).
-- Taken from the dev database on 2026-12-08. Left out: CHECK and EXCLUDE constraints, indexes, triggers, functions.

CREATE TABLE _sqlx_migrations (
  version bigint NOT NULL,
  description text NOT NULL,
  installed_on timestamp with time zone DEFAULT now() NOT NULL,
  success boolean NOT NULL,
  checksum bytea NOT NULL,
  execution_time bigint NOT NULL,
  PRIMARY KEY (version)
);

CREATE TABLE approval_flows (
  id bigint NOT NULL,
  uuid uuid DEFAULT gen_random_uuid() NOT NULL,
  request_type text NOT NULL,
  step integer NOT NULL,
  approver_role text NOT NULL,
  deleted_at timestamp with time zone,
  PRIMARY KEY (id),
  CONSTRAINT approval_flows_uuid_key UNIQUE (uuid)
);

CREATE TABLE attendance_days (
  id bigint NOT NULL,
  uuid uuid DEFAULT gen_random_uuid() NOT NULL,
  employee_id bigint NOT NULL,
  work_date date NOT NULL,
  branch_id bigint NOT NULL,
  period_id bigint,
  check_in_at timestamp with time zone,
  check_out_at timestamp with time zone,
  check_in_punch_id bigint,
  check_out_punch_id bigint,
  late_minutes integer DEFAULT 0 NOT NULL,
  early_leave_minutes integer DEFAULT 0 NOT NULL,
  overtime_minutes integer DEFAULT 0 NOT NULL,
  worked_minutes integer DEFAULT 0 NOT NULL,
  work_units numeric(4,2) DEFAULT 0 NOT NULL,
  status text NOT NULL,
  is_exception boolean DEFAULT false NOT NULL,
  applied_request_ids bigint[] DEFAULT '{}' NOT NULL,
  calculated_at timestamp with time zone DEFAULT now() NOT NULL,
  confirmed_by bigint,
  confirmed_at timestamp with time zone,
  CONSTRAINT attendance_days_employee_id_work_date_key UNIQUE (employee_id, work_date),
  PRIMARY KEY (id),
  CONSTRAINT attendance_days_uuid_key UNIQUE (uuid)
);

CREATE TABLE attendance_periods (
  id bigint NOT NULL,
  uuid uuid DEFAULT gen_random_uuid() NOT NULL,
  name text NOT NULL,
  start_date date NOT NULL,
  end_date date NOT NULL,
  status text DEFAULT 'open'NOT NULL,
  closed_by bigint,
  closed_at timestamp with time zone,
  deleted_at timestamp with time zone,
  PRIMARY KEY (id),
  CONSTRAINT attendance_periods_uuid_key UNIQUE (uuid)
);

CREATE TABLE audit_logs (
  id bigint NOT NULL,
  uuid uuid DEFAULT gen_random_uuid() NOT NULL,
  actor_id bigint,
  entity text NOT NULL,
  entity_id bigint NOT NULL,
  action text NOT NULL,
  before_data jsonb,
  after_data jsonb,
  reason text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id),
  CONSTRAINT audit_logs_uuid_key UNIQUE (uuid)
);

CREATE TABLE branches (
  id bigint NOT NULL,
  uuid uuid DEFAULT gen_random_uuid() NOT NULL,
  code text NOT NULL,
  name text NOT NULL,
  address text,
  timezone text DEFAULT 'Asia/Ho_Chi_Minh'NOT NULL,
  latitude numeric(9,6),
  longitude numeric(9,6),
  geofence_radius_m integer,
  late_grace_minutes integer DEFAULT 0 NOT NULL,
  early_leave_grace_minutes integer DEFAULT 0 NOT NULL,
  work_start_time time without time zone NOT NULL,
  work_end_time time without time zone NOT NULL,
  break_minutes integer DEFAULT 0 NOT NULL,
  work_weekdays smallint[] NOT NULL,
  status text DEFAULT 'active'NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  deleted_at timestamp with time zone,
  PRIMARY KEY (id),
  CONSTRAINT branches_uuid_key UNIQUE (uuid)
);

CREATE TABLE departments (
  id bigint NOT NULL,
  uuid uuid DEFAULT gen_random_uuid() NOT NULL,
  code text NOT NULL,
  name text NOT NULL,
  status text DEFAULT 'active'NOT NULL,
  deleted_at timestamp with time zone,
  PRIMARY KEY (id),
  CONSTRAINT departments_uuid_key UNIQUE (uuid)
);

CREATE TABLE device_user_mappings (
  id bigint NOT NULL,
  uuid uuid DEFAULT gen_random_uuid() NOT NULL,
  device_id bigint NOT NULL,
  device_user_id text NOT NULL,
  employee_id bigint NOT NULL,
  effective_from date DEFAULT CURRENT_DATE NOT NULL,
  effective_to date,
  deleted_at timestamp with time zone,
  PRIMARY KEY (id),
  CONSTRAINT device_user_mappings_uuid_key UNIQUE (uuid)
);

CREATE TABLE devices (
  id bigint NOT NULL,
  uuid uuid DEFAULT gen_random_uuid() NOT NULL,
  branch_id bigint NOT NULL,
  serial text NOT NULL,
  vendor text,
  model text,
  name text,
  integration text DEFAULT 'file_import'NOT NULL,
  status text DEFAULT 'active'NOT NULL,
  last_seen_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  deleted_at timestamp with time zone,
  PRIMARY KEY (id),
  CONSTRAINT devices_uuid_key UNIQUE (uuid)
);

CREATE TABLE employees (
  id bigint NOT NULL,
  uuid uuid DEFAULT gen_random_uuid() NOT NULL,
  code text NOT NULL,
  full_name text NOT NULL,
  phone text,
  email text,
  department_id bigint NOT NULL,
  branch_id bigint NOT NULL,
  position_id bigint,
  hired_on date,
  terminated_on date,
  status text DEFAULT 'active'NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  search_doc text,
  CONSTRAINT employees_code_key UNIQUE (code),
  PRIMARY KEY (id),
  CONSTRAINT employees_uuid_key UNIQUE (uuid)
);

CREATE TABLE holidays (
  id bigint NOT NULL,
  uuid uuid DEFAULT gen_random_uuid() NOT NULL,
  holiday_date date NOT NULL,
  name text NOT NULL,
  deleted_at timestamp with time zone,
  PRIMARY KEY (id),
  CONSTRAINT holidays_uuid_key UNIQUE (uuid)
);

CREATE TABLE positions (
  id bigint NOT NULL,
  uuid uuid DEFAULT gen_random_uuid() NOT NULL,
  code text NOT NULL,
  name text NOT NULL,
  deleted_at timestamp with time zone,
  PRIMARY KEY (id),
  CONSTRAINT positions_uuid_key UNIQUE (uuid)
);

CREATE TABLE raw_punches (
  id bigint NOT NULL,
  uuid uuid DEFAULT gen_random_uuid() NOT NULL,
  device_serial text NOT NULL,
  device_user_id text NOT NULL,
  punched_at timestamp with time zone NOT NULL,
  received_at timestamp with time zone DEFAULT now() NOT NULL,
  verify_type text,
  source text NOT NULL,
  source_file text,
  device_id bigint,
  employee_id bigint,
  raw_payload jsonb,
  CONSTRAINT raw_punches_device_serial_device_user_id_punched_at_key UNIQUE (device_serial, device_user_id, punched_at),
  PRIMARY KEY (id),
  CONSTRAINT raw_punches_uuid_key UNIQUE (uuid)
);

CREATE TABLE request_approvals (
  id bigint NOT NULL,
  uuid uuid DEFAULT gen_random_uuid() NOT NULL,
  request_id bigint NOT NULL,
  step integer NOT NULL,
  approver_id bigint NOT NULL,
  decision text NOT NULL,
  comment text,
  decided_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id),
  CONSTRAINT request_approvals_request_id_step_key UNIQUE (request_id, step),
  CONSTRAINT request_approvals_uuid_key UNIQUE (uuid)
);

CREATE TABLE requests (
  id bigint NOT NULL,
  uuid uuid DEFAULT gen_random_uuid() NOT NULL,
  employee_id bigint NOT NULL,
  branch_id bigint NOT NULL,
  request_type text NOT NULL,
  status text DEFAULT 'pending'NOT NULL,
  payload jsonb DEFAULT '{}'NOT NULL,
  reason text,
  attachment_url text,
  current_step integer DEFAULT 1 NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id),
  CONSTRAINT requests_uuid_key UNIQUE (uuid)
);

CREATE TABLE timesheets (
  id bigint NOT NULL,
  uuid uuid DEFAULT gen_random_uuid() NOT NULL,
  period_id bigint NOT NULL,
  employee_id bigint NOT NULL,
  branch_id bigint NOT NULL,
  scheduled_units numeric(6,2) DEFAULT 0 NOT NULL,
  worked_units numeric(6,2) DEFAULT 0 NOT NULL,
  holiday_days numeric(5,2) DEFAULT 0 NOT NULL,
  absent_days numeric(5,2) DEFAULT 0 NOT NULL,
  late_count integer DEFAULT 0 NOT NULL,
  late_minutes_total integer DEFAULT 0 NOT NULL,
  early_leave_count integer DEFAULT 0 NOT NULL,
  overtime_minutes integer DEFAULT 0 NOT NULL,
  status text DEFAULT 'draft'NOT NULL,
  manager_confirmed_by bigint,
  manager_confirmed_at timestamp with time zone,
  generated_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT timesheets_period_id_employee_id_key UNIQUE (period_id, employee_id),
  PRIMARY KEY (id),
  CONSTRAINT timesheets_uuid_key UNIQUE (uuid)
);

CREATE TABLE users (
  id bigint NOT NULL,
  uuid uuid DEFAULT gen_random_uuid() NOT NULL,
  employee_id bigint,
  email text NOT NULL,
  name text NOT NULL,
  password_hash text NOT NULL,
  role text NOT NULL,
  branch_id bigint,
  status text DEFAULT 'active'NOT NULL,
  last_login_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  search_doc text,
  deleted_at timestamp with time zone,
  PRIMARY KEY (id),
  CONSTRAINT users_uuid_key UNIQUE (uuid)
);

ALTER TABLE attendance_days ADD CONSTRAINT attendance_days_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES branches(id);
ALTER TABLE attendance_days ADD CONSTRAINT attendance_days_check_in_punch_id_fkey FOREIGN KEY (check_in_punch_id) REFERENCES raw_punches(id);
ALTER TABLE attendance_days ADD CONSTRAINT attendance_days_check_out_punch_id_fkey FOREIGN KEY (check_out_punch_id) REFERENCES raw_punches(id);
ALTER TABLE attendance_days ADD CONSTRAINT attendance_days_confirmed_by_fkey FOREIGN KEY (confirmed_by) REFERENCES users(id);
ALTER TABLE attendance_days ADD CONSTRAINT attendance_days_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES employees(id);
ALTER TABLE attendance_days ADD CONSTRAINT attendance_days_period_id_fkey FOREIGN KEY (period_id) REFERENCES attendance_periods(id);
ALTER TABLE attendance_periods ADD CONSTRAINT attendance_periods_closed_by_fkey FOREIGN KEY (closed_by) REFERENCES users(id);
ALTER TABLE audit_logs ADD CONSTRAINT audit_logs_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES users(id);
ALTER TABLE device_user_mappings ADD CONSTRAINT device_user_mappings_device_id_fkey FOREIGN KEY (device_id) REFERENCES devices(id);
ALTER TABLE device_user_mappings ADD CONSTRAINT device_user_mappings_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES employees(id);
ALTER TABLE devices ADD CONSTRAINT devices_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES branches(id);
ALTER TABLE employees ADD CONSTRAINT employees_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES branches(id);
ALTER TABLE employees ADD CONSTRAINT employees_department_id_fkey FOREIGN KEY (department_id) REFERENCES departments(id);
ALTER TABLE employees ADD CONSTRAINT employees_position_id_fkey FOREIGN KEY (position_id) REFERENCES positions(id);
ALTER TABLE raw_punches ADD CONSTRAINT raw_punches_device_id_fkey FOREIGN KEY (device_id) REFERENCES devices(id);
ALTER TABLE raw_punches ADD CONSTRAINT raw_punches_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES employees(id);
ALTER TABLE request_approvals ADD CONSTRAINT request_approvals_approver_id_fkey FOREIGN KEY (approver_id) REFERENCES users(id);
ALTER TABLE request_approvals ADD CONSTRAINT request_approvals_request_id_fkey FOREIGN KEY (request_id) REFERENCES requests(id) ON DELETE CASCADE;
ALTER TABLE requests ADD CONSTRAINT requests_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES branches(id);
ALTER TABLE requests ADD CONSTRAINT requests_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES employees(id);
ALTER TABLE timesheets ADD CONSTRAINT timesheets_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES branches(id);
ALTER TABLE timesheets ADD CONSTRAINT timesheets_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES employees(id);
ALTER TABLE timesheets ADD CONSTRAINT timesheets_manager_confirmed_by_fkey FOREIGN KEY (manager_confirmed_by) REFERENCES users(id);
ALTER TABLE timesheets ADD CONSTRAINT timesheets_period_id_fkey FOREIGN KEY (period_id) REFERENCES attendance_periods(id);
ALTER TABLE users ADD CONSTRAINT users_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES branches(id);
ALTER TABLE users ADD CONSTRAINT users_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES employees(id);
