sap.ui.define([
	"./BaseController",
	"sap/ui/model/json/JSONModel",
	"../model/formatter",
	"sap/ui/model/Filter",
	"sap/ui/model/FilterOperator",
	"sap/m/MessageBox",
	"sap/m/MessageToast"
], function (BaseController, JSONModel, formatter, Filter, FilterOperator, MessageBox, MessageToast) {
	"use strict";

	return BaseController.extend("in.abp.hr.retirement.controller.Worklist", {

		formatter: formatter,

		onInit: function () {
			this._updateFragment();
			this._getStartupParameters();
		},
		_updateFragment: function () {
			var oView = this.getView();
			var sFragmentName = "";
			sFragmentName = "in.abp.hr.retirement.Fragments.Retirement";
			var containerId = "";
			containerId = "fragmentContainerRETIREMENT";
			var oContainer = oView.byId(containerId);

			if (!oContainer) {
				return;
			}
			// oContainer.removeAllItems();
			// sap.ui.core.Fragment.load({
			// 	id: oView.getId(),
			// 	name: sFragmentName,
			// 	type: "XML",
			// 	controller: this
			// }).then(function (oFragment) {
			// 	this._oCurrentFragment = oFragment; //Added by Arnab.
			// 	oContainer.addItem(oFragment);
			// }.bind(this));
			oContainer.removeAllItems();
			if (this._oCurrentFragment) {
				this._oCurrentFragment.destroy();
			}
			this._oCurrentFragment = sap.ui.xmlfragment(
				oView.getId(),
				sFragmentName,
				this
			);
			oContainer.addItem(this._oCurrentFragment);
		},
		_getStartupParameters: function () {
			var oParams = this._readStartupParameters();

			this.empId = oParams.EmpId;
			this.actId = oParams.ActId;
			this.requestId = oParams.RequestId;
			this.loginId = this._getLoginId();

			var aMissing = [];
			if (!this.empId) { aMissing.push("EmpId"); }
			if (!this.actId) { aMissing.push("ActId"); }
			if (!this.requestId) { aMissing.push("RequestId"); }
			if (!this.loginId) { aMissing.push("UserId"); }

			if (aMissing.length > 0) {
				console.error("[ZRETMNTAPPREJ] Missing startup parameter(s): " + aMissing.join(", "),
					{ hash: window.location.hash, search: window.location.search, resolved: oParams });
				this.getView().getModel("employeeModel") &&
					this.getView().getModel("employeeModel").setProperty("/formVisible", false);
				MessageBox.error(
					"This request cannot be opened. Missing parameter(s): " + aMissing.join(", ") + ". " +
					"Please open the task from the Workflow Inbox."
				);
				return;
			}

			this.loadEmployeeData(this.empId, this.actId, this.loginId, this.requestId);
		},

		/**
		 * Resolves EmpId / ActId / RequestId. Nothing is hardcoded - the values must come
		 * from the launch context, in this order of precedence:
		 *   1. FLP component startup parameters (set by the launchpad / SWFVISU task link)
		 *   2. the intent hash   -> #zretapprej-approve?EmpId=..&ActId=..&RequestId=..
		 *   3. the page query string -> index.html?EmpId=..&ActId=..&RequestId=..  (standalone / local run)
		 * @private
		 * @returns {object} { EmpId, ActId, RequestId }
		 */
		_readStartupParameters: function () {
			// 1. FLP startup parameters - values arrive as arrays
			var oComponentData = this.getOwnerComponent().getComponentData() || {};
			var oStartup = oComponentData.startupParameters || {};
			function fromStartup(sKey) {
				var aValue = oStartup[sKey];
				return (aValue && aValue.length) ? String(aValue[0]).trim() : "";
			}

			// 2. intent hash  +  3. page query string
			var sHashQuery = (window.location.hash || "").split("?")[1] || "";
			var oHash = new URLSearchParams(sHashQuery);
			var oSearch = new URLSearchParams(window.location.search || "");
			function fromUrl(sKey) {
				var sValue = oHash.get(sKey) || oSearch.get(sKey) || "";
				return sValue.trim();
			}

			function resolve(sKey) {
				return fromStartup(sKey) || fromUrl(sKey);
			}

			return {
				EmpId: resolve("EmpId"),
				ActId: resolve("ActId") || resolve("ActionId"),
				// The workflow request key: current links send "RequestId",
				// older SWFVISU links sent "InstanceID" - accept both.
				RequestId: resolve("RequestId") || resolve("InstanceID")
			};
		},

		/**
		 * Logged-on user id from the launchpad. Empty when running standalone.
		 * @private
		 * @returns {string} the user id
		 */
		_getLoginId: function () {
			if (!window.sap || !sap.ushell || !sap.ushell.Container) {
				return "";
			}
			var sId = sap.ushell.Container.getService("UserInfo").getId() || "";
			var oUser = sap.ushell.Container.getUser();
			if (oUser) {
				MessageToast.show("Welcome " + oUser.getFullName());
			}
			return sId.trim();
		},
		loadEmployeeData: function (empId, actionId, loginId, requestId) {
			var oView = this.getView();
			var sEmpId = empId;
			var sActionID = actionId;
			var sLoginId = loginId;
			var sRequestId = requestId || this.requestId || "";
			// Create or get existing JSON model
			var oEmpModel = oView.getModel("employeeModel");
			if (!oEmpModel) {
				oEmpModel = new JSONModel();
				oView.setModel(oEmpModel, "employeeModel");
			}
			var oDataModel = this.getOwnerComponent().getModel(); // Reuse component model
			var aFilters = [
				new sap.ui.model.Filter("EmpId", sap.ui.model.FilterOperator.EQ, sEmpId),
				new sap.ui.model.Filter("ActionId", sap.ui.model.FilterOperator.EQ, sActionID),
				new sap.ui.model.Filter("UserId", sap.ui.model.FilterOperator.EQ, sLoginId)
			];
			// Open Task: pass the workflow RequestId (from the FLP / SWFVISU URL) to the backend
			// so MYWORKLISTCNFRMS_GET_ENTITYSET receives it in IT_FILTER_SELECT_OPTIONS.
			if (sRequestId) {
				aFilters.push(new sap.ui.model.Filter("RequestId", sap.ui.model.FilterOperator.EQ, sRequestId));
			}

			/* ---- DEBUG: what is being sent to MYWORKLISTCNFRMS_GET_ENTITYSET ---- */
			console.log("[ZRETMNTAPPREJ] GET /MyWorkListCnfrmSet -> filters being sent:", {
				EmpId: sEmpId,
				ActionId: sActionID,
				UserId: sLoginId,
				RequestId: sRequestId || "(EMPTY - not sent!)"
			});
			console.log("[ZRETMNTAPPREJ] URL hash:", window.location.hash);
			console.log("[ZRETMNTAPPREJ] filter count:", aFilters.length,
				aFilters.map(function (f) { return f.sPath + " eq '" + f.oValue1 + "'"; }).join(" and "));
			/* -------------------------------------------------------------------- */

			oView.setBusy(true);
			oDataModel.read("/MyWorkListCnfrmSet", {
				filters: aFilters,
				success: function (oData) {
					oView.setBusy(false);
					if (oData.results && oData.results.length > 0) {
						var oSrvData = oData.results[0];
						oEmpModel.setData({
							formVisible: true,
							EmpId: oSrvData.EmpId || "",
							EmpName: oSrvData.EmpName || "",
							EffectiveDate: oSrvData.EffectiveDate || new Date(),
							RequestId: oSrvData.RequestId || "",
							Emp: `${oSrvData.EmpId.replace(/^0+/, "")} - ${oSrvData.EmpName}` || "",
							SBU: `${oSrvData.SbuText} - ${oSrvData.OrgUnitText}` || "",
							Location: `${oSrvData.LocationText} - ${oSrvData.BuildingText}` || "",
							Designation: oSrvData.Designation || "",
							manager: oSrvData.ManagerName.replace(/^0+/, "") || "",
							RM_Designation: oSrvData.ManagerDesig || "",
							MM_EmpID: oSrvData.MatrixManagerName.replace(/^0+/, "") || "",
							MM_Designation: oSrvData.MatrixManagerDesig || "",
							NewRM: oSrvData.NewRm1Name || "",
							Status: oSrvData.Status || "Open",
							EL: oSrvData.EL || "", // Accumulated Earned Leave
							service_year: oSrvData.service_year || "", // Completed Years of Service
							RetirementDate: oSrvData.RetirementDate || "" // Effective Date of Retirement
						});

						// Bind feedback model
						if (typeof this.setEmployeeAndFeedbackModel === "function") { this.setEmployeeAndFeedbackModel(oSrvData); }

					} else {
						sap.m.MessageToast.show("No data found for employee " + sEmpId);
						oEmpModel.setData({});
					}
				}.bind(this),
				error: function (oError) {
					oView.setBusy(false);
					console.error("Error fetching employee details:", oError.statusCode, oError.statusText, oError.responseText);
					sap.m.MessageToast.show("Failed to fetch employee details.");
				}
			});
		},
		/* ROITech: Approve / Reject -> POST /RetirementSet (RETIREMENTSET_CREATE_ENTITY) */
		onApprove: function () {
			this._submitDecision("APP");
		},

		onReject: function () {
			this._submitDecision("REJ");
		},

		_submitDecision: function (sOperation) {
			var oView = this.getView();
			var oDataModel = this.getOwnerComponent().getModel();
			var oEmployeeModel = oView.getModel("employeeModel");
			var oRetDate = oEmployeeModel.getProperty("/RetirementDate");
			var sRetDate = oRetDate ? sap.ui.core.format.DateFormat.getDateInstance({ pattern: "yyyy-MM-dd" }).format(new Date(oRetDate)) : "";

			var oPayload = {
				Operation: sOperation,
				EmpId: oEmployeeModel.getProperty("/EmpId"),
				ActionId: this.actId || "",
				RetirementDate: sRetDate // Effective Date of Retirement (editable), "yyyy-MM-dd"
			};
			oView.setBusy(true);
			oDataModel.create("/RetirementSet", oPayload, {
				success: function () {
					oView.setBusy(false);
					var sMsg = sOperation === "APP" ? "The request has been approved successfully." : "The request has been rejected.";
					MessageBox.success(sMsg, {
						title: "Success",
						onClose: function () {
							oView.setBusy(true);
							var oParams = new URLSearchParams(window.location.search);
							window.location.href = window.location.origin + "/sap/bc/ui2/flp?sap-client=" + (oParams.get("sap-client") || "200") +
								"&sap-language=" + (oParams.get("sap-language") || "EN") + "#WorkflowTask-displayInbox?allItems=true";
						}
					});
				},
				error: function () {
					oView.setBusy(false);
					MessageBox.error("Operation failed. Please try again.");
				}
			});
		}

	});
});