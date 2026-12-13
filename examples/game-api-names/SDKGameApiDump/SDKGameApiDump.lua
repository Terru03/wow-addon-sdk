-- Saves the global names that the game provides, for @wow-addon/game-api-names (issue #85).
-- It only reads the game. Run it with no other AddOns enabled, then log out or /reload.
-- otherAddOns counts the other AddOns that are loaded, since only loaded code can add globals.
local ADDON_NAME = ...
local IDENTIFIER = "^[%a_][%w_]*$"
local TYPES = { ["function"] = true, table = true, string = true, number = true, boolean = true, userdata = true }

-- A widget such as UIParent keeps its handle at key 0; its methods are not listed.
local function isWidget(value)
  return type(rawget(value, 0)) == "userdata"
end

local function otherAddOns()
  local api = C_AddOns or {}
  local count = (api.GetNumAddOns or GetNumAddOns)()
  local info = api.GetAddOnInfo or GetAddOnInfo
  local loaded = api.IsAddOnLoaded or IsAddOnLoaded
  local others = 0
  for index = 1, count do
    local name = info(index)
    if name ~= ADDON_NAME and loaded(index) then others = others + 1 end
  end
  return others
end

local function collect()
  local names = {}
  for name, value in pairs(_G) do
    local kind = type(value)
    if type(name) == "string" and name:match(IDENTIFIER) and TYPES[kind] and name ~= "SDKGameApiDumpDB" then
      names[#names + 1] = kind .. " " .. name
      -- _G is a global table too; its functions are already listed by their own names.
      if kind == "table" and value ~= _G and not isWidget(value) then
        for key, member in pairs(value) do
          if type(key) == "string" and key:match(IDENTIFIER) and type(member) == "function" then
            names[#names + 1] = "function " .. name .. "." .. key
          end
        end
      end
    end
  end
  table.sort(names)
  return names
end

local frame = CreateFrame("Frame")
frame:RegisterEvent("PLAYER_LOGIN")
frame:SetScript("OnEvent", function(self)
  self:UnregisterEvent("PLAYER_LOGIN")
  local names = collect()
  local version, build, _, interface = GetBuildInfo()
  local others = otherAddOns()
  SDKGameApiDumpDB = {
    dumpVersion = 1,
    version = version,
    build = build,
    interface = interface,
    projectId = WOW_PROJECT_ID or 0,
    date = date("%Y-%m-%d"),
    otherAddOns = others,
    names = names,
  }
  if others > 0 then
    print(("SDK game API dump: %d other AddOns are loaded. Disable them and run it again."):format(others))
  else
    print(("SDK game API dump: %d names saved. Log out or /reload to write the file."):format(#names))
  end
end)
