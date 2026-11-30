-- Ordna Sync for DaVinci Resolve
--
-- Run from Workspace > Scripts > Ordna Sync. It reads the lists Ordna keeps of
-- what it has filed, mirrors the project's folders as bins, imports clips that
-- are not in the media pool yet, fills in Shot and Take, and re-points clips
-- whose files Ordna has since moved. It never removes or renames anything.
--
-- Written in Lua because Resolve always has Lua; Python depends on what is
-- installed. Whatever happens, the last line of a run is written to a status
-- file that the Ordna dashboard reads, so a failure here is visible there.

local REDA_BRIDGE = nil      -- the installer writes the real folder here
local LIVE = false           -- the "Ordna Live Sync" copy sets this to true

local HOME = os.getenv("HOME") or ""
local BRIDGE = REDA_BRIDGE or (HOME .. "/Library/Application Support/Ordna/bridge")
local SEP = "\t"

local function log(msg) print("[Ordna] " .. tostring(msg)) end

local function read_lines(path)
  local out = {}
  local fh = io.open(path, "r")
  if not fh then return nil end
  for line in fh:lines() do
    line = line:gsub("\r$", "")
    if line ~= "" then out[#out + 1] = line end
  end
  fh:close()
  return out
end

local function split(line)
  local out, start = {}, 1
  while true do
    local i = line:find(SEP, start, true)
    if not i then out[#out + 1] = line:sub(start); break end
    out[#out + 1] = line:sub(start, i - 1)
    start = i + 1
  end
  return out
end

local function exists(path)
  local fh = io.open(path, "rb")
  if fh then fh:close(); return true end
  return false
end

local function write_status(fields)
  local fh = io.open(BRIDGE .. "/status-resolve.tsv", "w")
  if not fh then return end
  fields.time = tostring(os.time())
  fields.script = LIVE and "live" or "once"
  for k, v in pairs(fields) do
    fh:write(k, SEP, (tostring(v):gsub("[\t\r\n]", " ")), "\n")
  end
  fh:close()
end

local function words(text)
  local out = {}
  for w in text:lower():gmatch("[a-z0-9]+") do out[#out + 1] = w end
  return out
end

-- Does the Resolve project's name mention this Ordna project? Whole words only.
local function mentions(project_name, alias)
  local a, p = words(alias), words(project_name)
  local joined = table.concat(a)
  if #joined < 3 then return 0 end
  for i = 1, #p - #a + 1 do
    local hit = true
    for j = 1, #a do if p[i + j - 1] ~= a[j] then hit = false; break end end
    if hit then return #joined end
  end
  for i = 1, #p do
    if p[i] == joined then return #joined end
    if p[i + 1] and (p[i] .. p[i + 1]) == joined then return #joined end
  end
  return 0
end

local function pick_project(resolve_name)
  local lines = read_lines(BRIDGE .. "/index.tsv")
  if not lines then return nil, "Ordna has not written its lists yet. Is Ordna running?" end
  local best, best_score, active = nil, 0, nil
  for _, line in ipairs(lines) do
    local f = split(line)
    local entry = { slug = f[1], name = f[2], code = f[3], active = f[4] == "1", root = f[6] or "" }
    if entry.active then active = entry end
    for alias in ((f[5] or "") .. "|" .. (f[2] or "")):gmatch("[^|]+") do
      local score = mentions(resolve_name, alias)
      if score > best_score then best, best_score = entry, score end
    end
  end
  if best then return best, nil, "name" end
  if active then return active, nil, "active" end
  return nil, "No Ordna project matches \"" .. resolve_name .. "\" and none is active."
end

local function list(value)       -- Resolve hands back tables; be tolerant of nil
  local out = {}
  if type(value) == "table" then
    for _, v in pairs(value) do out[#out + 1] = v end
  end
  return out
end

local function clip_path(item)
  local ok, value = pcall(function() return item:GetClipProperty("File Path") end)
  if ok and type(value) == "string" then return value end
  return ""
end

local function find_bin(pool, parent, name)
  for _, sub in ipairs(list(parent:GetSubFolderList())) do
    if sub:GetName() == name then return sub end
  end
  return pool:AddSubFolder(parent, name)
end

local function bin_for(pool, root, rel)
  local folder = root
  for part in rel:gmatch("[^/]+") do
    folder = find_bin(pool, folder, part)
    if not folder then return nil end
  end
  return folder
end

local function walk(folder, visit)
  for _, item in ipairs(list(folder:GetClipList())) do visit(item) end
  for _, sub in ipairs(list(folder:GetSubFolderList())) do walk(sub, visit) end
end

local function sync(resolve)
  local manager = resolve:GetProjectManager()
  local project = manager and manager:GetCurrentProject()
  if not project then return { error = "No project is open in Resolve." } end
  local resolve_name = project:GetName() or ""
  local entry, err, how = pick_project(resolve_name)
  if not entry then return { project = resolve_name, error = err } end
  local rows = read_lines(BRIDGE .. "/projects/" .. entry.slug .. ".tsv") or {}
  local pool = project:GetMediaPool()
  local root = pool:GetRootFolder()
  local was = pool:GetCurrentFolder()

  -- everything already in the pool, by file path
  local have, linked = {}, {}
  walk(root, function(item)
    local p = clip_path(item)
    if p ~= "" then have[p] = item; linked[#linked + 1] = p end
  end)

  -- 1. clips whose files Ordna moved: point them at the new place
  local relinked = 0
  for _, line in ipairs(read_lines(BRIDGE .. "/relink.tsv") or {}) do
    local f = split(line)
    local old, new = f[1], f[2]
    local item = old and have[old]
    if item and new and not have[new] and exists(new) and not exists(old) then
      local ok, done = pcall(function() return item:ReplaceClip(new) end)
      if ok and done then
        relinked = relinked + 1
        have[new], have[old] = item, nil
      end
    end
  end

  -- 2. import what is new, bin by bin
  local wanted, order = {}, {}
  for _, line in ipairs(rows) do
    local f = split(line)
    local rel, path = f[1] or "", f[2]
    if path and not have[path] and exists(path) then
      if not wanted[rel] then wanted[rel] = {}; order[#order + 1] = rel end
      table.insert(wanted[rel], { path = path, shot = f[4] or "", take = f[5] or "",
        source = f[6] or "", original = f[7] or "", prompt = f[9] or "" })
    end
  end
  local imported, failed = 0, 0
  for _, rel in ipairs(order) do
    local bin = bin_for(pool, root, rel)
    if bin then
      pool:SetCurrentFolder(bin)
      local paths, by_path = {}, {}
      for _, row in ipairs(wanted[rel]) do paths[#paths + 1] = row.path; by_path[row.path] = row end
      local items = list(pool:ImportMedia(paths))
      for _, item in ipairs(items) do
        imported = imported + 1
        local row = by_path[clip_path(item)]
        if row then
          pcall(function()
            if row.shot ~= "" then item:SetMetadata("Shot", row.shot) end
            if row.take ~= "" then item:SetMetadata("Take", row.take) end
            if row.source ~= "" then item:SetMetadata("Keywords", row.source) end
            if row.prompt ~= "" then item:SetMetadata("Description", row.prompt) end
            if row.original ~= "" then item:SetMetadata("Comments", "was " .. row.original) end
          end)
          linked[#linked + 1] = row.path
        end
      end
      failed = failed + (#paths - #items)
    else
      failed = failed + #wanted[rel]
    end
  end
  if was then pool:SetCurrentFolder(was) end

  -- 3. tell Ordna which files this project uses, so it never moves them
  local fh = io.open(BRIDGE .. "/linked-resolve.tsv", "w")
  if fh then
    for _, p in ipairs(linked) do fh:write(p, "\n") end
    fh:close()
  end
  return { project = resolve_name, matched = entry.name, matched_by = how, listed = #rows,
           imported = imported, relinked = relinked, failed = failed, error = "" }
end

local function run_once()
  local app = resolve
  if not app and Resolve then app = Resolve() end
  if not app and bmd and bmd.scriptapp then app = bmd.scriptapp("Resolve") end
  if not app then
    write_status({ error = "Could not reach Resolve from the script." })
    log("Could not reach Resolve from the script.")
    return nil
  end
  local ok, result = pcall(sync, app)
  if not ok then result = { error = "Script error: " .. tostring(result) } end
  write_status(result)
  if result.error and result.error ~= "" then
    log(result.error)
  else
    log(string.format("%s: imported %d, relinked %d, %d could not be imported (project \"%s\")",
      result.matched, result.imported, result.relinked, result.failed, result.project))
  end
  return result
end

local function pause(seconds)
  if bmd and bmd.wait then bmd.wait(seconds) else os.execute("sleep " .. tostring(seconds)) end
end

if LIVE then
  log("Live sync started. Close this script from Workspace > Scripts to stop.")
  local rounds = REDA_LIVE_ROUNDS or math.huge       -- tests set a small number
  local n = 0
  while n < rounds do
    local result = run_once()
    if not result then break end
    n = n + 1
    if n < rounds then pause(4) end
  end
else
  run_once()
end
