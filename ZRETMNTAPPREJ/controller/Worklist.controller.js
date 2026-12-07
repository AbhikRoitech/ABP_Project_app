sap.ui.define([
	"./BaseController",
	"sap/ui/model/json/JSONModel",
	"../model/formatter",
	"sap/ui/model/Filter",
	"sap/ui/model/FilterOperator",
	"sap/m/MessageBox"
], function (BaseController, JSONModel, formatter, Filter, FilterOperator, MessageBox) {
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
			// Call OData read with default EmpId
			var hash = window.location.hash; // e.g., "#zletteraporove-approve?EmpId=00011915&ActId=Z7"
			// Split hash to get query string
			if (hash) {
				var _self = this;
				_self.loginId = sap.ushell.Container.getService("UserInfo").getId();
				var oUser = sap.ushell.Container.getUser();
				if (oUser) {
					sap.m.MessageToast.show("Welcome " + oUser.getFullName());
				}
				var queryString = hash.split('?')[1]; // "EmpId=00011915&ActId=Z7"
				if (queryString) {
					var params = new URLSearchParams(queryString);
					_self.empId = params.get("EmpId");
					_self.actId = params.get("ActId");
					_self.InstanceID = params.get("InstanceID");
				}
				this.loadEmployeeData(_self.empId, _self.actId, _self.loginId);
			} else {
				//_self.empId = "00011915";
				//_self.loginId = "ROI_FRD"; //Hardcoded
				this.loadEmployeeData("00011915", "Z7", "P00011779"); // run for local enviroment
			}
		},
		loadEmployeeData: function (empId, actionId, loginId) {
			var oView = this.getView();
			var sEmpId = empId;
			var sActionID = actionId;
			var sLoginId = loginId;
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
			// Open Task: pass workflow InstanceID (from SWFVISU URL) to backend
			if (this.InstanceID) {
				aFilters.push(new sap.ui.model.Filter("InstanceID", sap.ui.model.FilterOperator.EQ, this.InstanceID));
			}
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
					console.error("Error fetching employee details:", oError);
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